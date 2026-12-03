// Shared PostgreSQL transaction kernel. HTTP wiring and identity authentication
// are separate: actor MUST come from a trusted session, never a request body.
const identifier = value => {
  if(typeof value !== 'string' || !/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(value))
    throw Error('Invalid admission identifier');
  return value.replace(/([a-z0-9])([A-Z])/g,'$1_$2').toLowerCase();
};
const quoted = value => '"'+identifier(value)+'"';
const table = value => 'public.'+quoted(value);

export function compileAdmissionPolicy(ir, policy) {
  const keys=['resourceEntity','participantEntity','groupField','sectionField',
    'capacityField','costField','limitField','daysField','startField','endField','waitlistCapacity'];
  if(!policy || Object.keys(policy).length!==keys.length || keys.some(k=>!(k in policy)))
    throw Error('Incomplete admission policy');
  for(const key of keys.filter(k=>k!=='waitlistCapacity')) identifier(policy[key]);
  if(!Number.isInteger(policy.waitlistCapacity)||policy.waitlistCapacity<1||policy.waitlistCapacity>1000)
    throw Error('Invalid admission waitlist capacity');
  const resource=ir.entities.find(e=>e.name===policy.resourceEntity);
  const participant=ir.entities.find(e=>e.name===policy.participantEntity);
  if(!resource||!participant||resource===participant) throw Error('Invalid admission entities');
  const required=(entity,name,type)=>{
    const field=entity.fields.find(f=>f.name===name);
    if(!field||field.type!==type||!field.required||field.nullable||field.initial!==undefined||
      field.reference||field.ownerManaged||field.computedSum||field.computedProduct||
      field.computedRoundedProduct||field.computedDiscountedTotal||field.requiredWhen||field.forbidWhen)
      throw Error('Invalid admission field '+entity.name+'.'+name);
    return field;
  };
  for(const entity of [resource,participant]) {
    identifier(entity.publicIdentity);
    if(!required(entity,entity.publicIdentity,'string').unique) throw Error('Admission requires unique identity');
    if(ir.operations.some(op=>op.entity===entity.name&&!['create','get','listPage','health',...(entity===resource?['admitSelf','withdrawSelf']:[])].includes(op.behavior.kind)))
      throw Error('Admission resource and participant inputs must be immutable');
  }
  if(ir.operations.some(op=>op.behavior.kind==='create'&&op.capability===op.entity.toLowerCase()+'.write.tenant')||
     [resource,participant].some(e=>e.fields.some(f=>f.ownerManaged)))
    throw Error('Admission does not support owner-managed or tenant-scoped entities');
  for(const op of ir.operations.filter(op=>['admitSelf','withdrawSelf'].includes(op.behavior.kind))) {
    const admit=op.behavior.kind==='admitSelf';
    if(op.entity!==resource.name || Object.keys(op.behavior).length!==1 ||
       !op.capability || op.capability==='public' ||
       !/^[A-Za-z][A-Za-z0-9_.:-]{0,127}$/.test(op.capability) ||
       op.method!==(admit?'POST':'DELETE') ||
       op.path!==(admit?'/api/me/enrollments':'/api/me/enrollments/{name}/{section}') ||
       ![admit?201:204,400,401,403,404,...(admit?[409]:[])].every(s=>op.statuses.includes(s)) ||
       policy.groupField!=='name'||policy.sectionField!=='section')
      throw Error('Invalid self-admission operation '+op.name);
  }
  const resourceFields=['groupField','sectionField','capacityField','costField','daysField','startField','endField'];
  if(new Set(resourceFields.map(k=>policy[k])).size!==resourceFields.length || resourceFields.some(k=>policy[k]===resource.publicIdentity))
    throw Error('Admission fields must be distinct');
  for(const key of ['groupField','sectionField']) required(resource,policy[key],'string');
  if(JSON.stringify(resource.uniqueTogether)!==JSON.stringify([policy.groupField,policy.sectionField]))
    throw Error('Admission requires a unique group/section pair');
  const bounded=(entity,name,min,max)=>{
    const field=required(entity,name,'int32');
    if(!Number.isInteger(field.min)||!Number.isInteger(field.max)||field.min<min||field.max>max||field.min>field.max)
      throw Error('Admission needs bounded integer '+name);
    return field;
  };
  bounded(resource,policy.capacityField,1,2147483647);
  bounded(resource,policy.costField,1,2147483647);
  bounded(participant,policy.limitField,1,2147483647);
  bounded(resource,policy.daysField,0,127);
  bounded(resource,policy.startField,0,1439);
  const end=bounded(resource,policy.endField,0,1439);
  if(end.greaterThanField!==policy.startField||end.comparisonInclusive!==true)
    throw Error('Admission needs an inclusive ordered time range');
  const r=table(resource.name),p=table(participant.name);
  const rk=quoted(resource.publicIdentity),pk=quoted(participant.publicIdentity);
  const [group,section,capacity,cost,days,start,finish]=resourceFields.map(k=>quoted(policy[k]));
  const limit=quoted(policy.limitField);
  const prefix='pia_'+identifier(resource.name)+'_admission';
  if(prefix.length>40) throw Error('Admission namespace too long');
  if(ir.entities.some(e=>['','_events','_lock'].some(s=>identifier(e.name)===prefix+s)))
    throw Error('Admission table name collision');
  const q=s=>'public."'+prefix+s+'"';
  const live=q(''),events=q('_events'),mutex=q('_lock');
  const admit=q('_admit'),withdraw=q('_withdraw');
  const ddl=`
CREATE TABLE ${mutex} (singleton BOOLEAN PRIMARY KEY CHECK(singleton));
INSERT INTO ${mutex} VALUES (TRUE);
CREATE TABLE ${live} (
 ticket BIGSERIAL PRIMARY KEY,
 actor TEXT NOT NULL REFERENCES ${p}(${pk}) ON DELETE RESTRICT,
 resource TEXT NOT NULL REFERENCES ${r}(${rk}) ON DELETE RESTRICT,
 state TEXT NOT NULL CHECK(state IN ('enrolled','waitlisted')),
 UNIQUE(actor,resource)
);
CREATE INDEX "${prefix}_fifo" ON ${live}(resource,state,ticket);
CREATE TABLE ${events} (
 sequence BIGSERIAL PRIMARY KEY,
 actor TEXT NOT NULL REFERENCES ${p}(${pk}) ON DELETE RESTRICT,
 resource TEXT NOT NULL REFERENCES ${r}(${rk}) ON DELETE RESTRICT,
 action TEXT NOT NULL CHECK(action IN ('enrolled','waitlisted','withdrawn','promoted'))
);
ALTER TABLE ${r} ADD CONSTRAINT "${prefix}_arranged"
 CHECK (${days}<>0 OR (${start}=0 AND ${finish}=0));

CREATE FUNCTION ${admit}(actor_id TEXT, group_id TEXT, section_id TEXT)
RETURNS TEXT LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $admission$
DECLARE offering ${r}%ROWTYPE; person ${p}%ROWTYPE; outcome TEXT;
BEGIN
 IF current_setting('transaction_isolation') <> 'read committed' THEN
  RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='unsupported_isolation';
 END IF;
 PERFORM singleton FROM ${mutex} WHERE singleton FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='missing_admission_lock'; END IF;
 SELECT * INTO person FROM ${p} WHERE ${pk}=$1;
 IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P0002', MESSAGE='participant_not_found'; END IF;
 SELECT * INTO offering FROM ${r} WHERE ${group}=$2 AND ${section}=$3;
 IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P0002', MESSAGE='resource_not_found'; END IF;
 IF EXISTS(SELECT 1 FROM ${live} a JOIN ${r} c ON c.${rk}=a.resource
   WHERE a.actor=$1 AND c.${group}=offering.${group}) THEN
  RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='duplicate_course';
 END IF;
 IF (SELECT COALESCE(SUM(c.${cost}::BIGINT),0) FROM ${live} a JOIN ${r} c ON c.${rk}=a.resource
   WHERE a.actor=$1) + offering.${cost}::BIGINT > person.${limit} THEN
  RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='credits_exceeded';
 END IF;
 IF EXISTS(SELECT 1 FROM ${live} a JOIN ${r} c ON c.${rk}=a.resource
   WHERE a.actor=$1 AND (c.${days} & offering.${days})<>0
    AND c.${start}<=offering.${finish} AND offering.${start}<=c.${finish}) THEN
  RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='schedule_conflict';
 END IF;
 IF (SELECT COUNT(*) FROM ${live} WHERE resource=offering.${rk} AND state='enrolled') < offering.${capacity} THEN
  outcome:='enrolled';
 ELSIF (SELECT COUNT(*) FROM ${live} WHERE resource=offering.${rk} AND state='waitlisted') < ${policy.waitlistCapacity} THEN
  outcome:='waitlisted';
 ELSE
  RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='capacity_exhausted';
 END IF;
 INSERT INTO ${live}(actor,resource,state) VALUES($1,offering.${rk},outcome);
 INSERT INTO ${events}(actor,resource,action) VALUES($1,offering.${rk},outcome);
 RETURN outcome;
END;
$admission$;

CREATE FUNCTION ${withdraw}(actor_id TEXT, group_id TEXT, section_id TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $admission$
DECLARE resource_id TEXT; old_state TEXT; promoted_actor TEXT;
BEGIN
 IF current_setting('transaction_isolation') <> 'read committed' THEN
  RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='unsupported_isolation';
 END IF;
 PERFORM singleton FROM ${mutex} WHERE singleton FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='missing_admission_lock'; END IF;
 SELECT ${rk} INTO resource_id FROM ${r} WHERE ${group}=$2 AND ${section}=$3;
 IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P0002', MESSAGE='resource_not_found'; END IF;
 DELETE FROM ${live} WHERE actor=$1 AND resource=resource_id RETURNING state INTO old_state;
 IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P0002', MESSAGE='membership_not_found'; END IF;
 INSERT INTO ${events}(actor,resource,action) VALUES($1,resource_id,'withdrawn');
 IF old_state='enrolled' THEN
  UPDATE ${live} SET state='enrolled' WHERE ticket=(SELECT ticket FROM ${live}
   WHERE resource=resource_id AND state='waitlisted' ORDER BY ticket LIMIT 1)
   RETURNING actor INTO promoted_actor;
  IF FOUND THEN
   INSERT INTO ${events}(actor,resource,action) VALUES(promoted_actor,resource_id,'promoted');
  END IF;
 END IF;
END;
$admission$;
REVOKE ALL ON FUNCTION ${admit}(TEXT,TEXT,TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION ${withdraw}(TEXT,TEXT,TEXT) FROM PUBLIC;
`;
  return {ddl,admitSql:`SELECT ${admit}($1,$2,$3) AS state`,
    withdrawSql:`SELECT ${withdraw}($1,$2,$3)`,membershipTable:live,eventTable:events};
}
