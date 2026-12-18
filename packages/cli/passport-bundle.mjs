// R3 opt-in: bundle a deterministic Project Passport with a generated app.
// This creates documentation, not customer approval, runtime authorization or test evidence.
import {existsSync,lstatSync,readFileSync,readdirSync,mkdirSync,writeFileSync} from "node:fs";
import {join,resolve,dirname} from "node:path";
import {fileURLToPath} from "node:url";
import {generatePassport,verifyPassport} from "../../scripts/research/project-passport.mjs";
import {snapshotContractSource} from "./contract-source-snapshot.mjs";

function checkedInput(path,label){
  const full=resolve(path);
  const stat=lstatSync(full);
  if(!stat.isFile()||stat.isSymbolicLink()||stat.size>=4194304)
    throw Error("Unsafe "+label+" input file");
  return readFileSync(full);
}

export function bundlePassport(out,{requirements,decisions,project,contractSha256}={}){
  const root=resolve(out);
  if(!existsSync(root)||!lstatSync(root).isDirectory()||lstatSync(root).isSymbolicLink())
    throw Error("Generated application directory required");
  const names=new Set(readdirSync(root));
  if(names.has("passport")||names.has("protocolia-passport-inputs")||
     names.has("protocolia-passport-verify.mjs")||names.has("protocolia-passport-runtime")||
     names.has("protocolia-contract-source")||
     names.has("protocolia-contract-source.lock.json")||
     names.has("protocolia-contract-source-verify.mjs")||
     names.has("PROJECT_HANDOFF.md")||names.has("AGENTS.md"))
    throw Error("Refusing to replace existing Passport or source files");
  const ir=join(root,"protocolia-contract-ir.json");
  checkedInput(ir,"generated IR");
  // Read both source files *before* writing to protect against aliases and
  // dangling symlinks; the Passport validator subsequently checks semantics.
  const reqBytes=requirements?checkedInput(requirements,"requirements"):null;
  const decisionBytes=decisions?checkedInput(decisions,"decisions"):null;
  // R4 prerequisite: no source TypeSpec means the documented application
  // cannot be rebuilt from the handoff package. Freeze the exact compiler
  // inputs and verify the CLI's original pre-build contract digest.
  if(typeof project!=="string"||typeof contractSha256!=="string")
    throw Error("Passport requires authoritative TypeSpec project and build digest");
  const contractSource=snapshotContractSource(project,
    join(root,"protocolia-contract-source"),contractSha256);
  let reqPath,decisionPath;
  if(reqBytes||decisionBytes){
    const inputs=join(root,"protocolia-passport-inputs");
    mkdirSync(inputs);
    if(reqBytes){
      reqPath=join(inputs,"requirements.json");
      writeFileSync(reqPath,reqBytes,{flag:"wx"});
    }
    if(decisionBytes){
      decisionPath=join(inputs,"decisions.json");
      writeFileSync(decisionPath,decisionBytes,{flag:"wx"});
    }
  }
  const dest=join(root,"passport");
  const generated=generatePassport(ir,dest,reqPath,decisionPath);
  const verified=verifyPassport(ir,dest,reqPath,decisionPath);
  if(generated.irSha256!==verified.irSha256)
    throw Error("Inconsistent Project Passport generated IR");
  // Copy only reviewed local verifier dependencies, byte-for-byte. Rewrite
  // their static import paths, never evaluate or bundle consumer source.
  // The complete runtime directory is covered by the outer ownership seal.
  const verifier=resolve(dirname(fileURLToPath(import.meta.url)),
    "../../scripts/research/project-passport.mjs");
  const dependencies=[
    {from:"../../packages/adapters/account-login-wire.mjs",name:"account-login-wire.mjs",direct:false,edges:[]},
    {from:"../../packages/adapters/account-roles.mjs",name:"account-roles.mjs",direct:false,edges:[]},
    {from:"../../packages/adapters/account-profile.mjs",name:"account-profile.mjs",direct:true,edges:[
      ["import {accountLoginWire} from './account-login-wire.mjs';","account-login-wire.mjs"],
      ["import {accountRolePlan,accountAdminPlans} from './account-roles.mjs';","account-roles.mjs"]
    ]},
    {from:"../../packages/adapters/authentication-attempt-policy.mjs",name:"authentication-attempt-policy.mjs",direct:false,edges:[]},
    {from:"../../packages/adapters/authentication-attempt-sql.mjs",name:"authentication-attempt-sql.mjs",direct:false,edges:[
      ['import {bindAuthenticationAttemptPolicy} from "./authentication-attempt-policy.mjs";',"authentication-attempt-policy.mjs"]
    ]},
    {from:"../../packages/adapters/authentication-session-sql.mjs",name:"authentication-session-sql.mjs",direct:false,edges:[
      ['import {authenticationAttemptSql} from "./authentication-attempt-sql.mjs";',"authentication-attempt-sql.mjs"]
    ]},
    {from:"../../packages/adapters/domain-pattern.mjs",name:"domain-pattern.mjs",direct:false,edges:[]},
    {from:"../../packages/adapters/managed-identity-plan.mjs",name:"managed-identity-plan.mjs",direct:true,edges:[
      ['import {authenticationSessionSql} from "./authentication-session-sql.mjs";',"authentication-session-sql.mjs"],
      ['import {supportsDomainPattern} from "./domain-pattern.mjs";',"domain-pattern.mjs"]
    ]},
    {from:"../../packages/adapters/managed-contextual-read.mjs",name:"managed-contextual-read.mjs",direct:false,edges:[
      ['import {bindManagedIdentity} from "./managed-identity-plan.mjs";',"managed-identity-plan.mjs"]
    ]},
    {from:"../../packages/adapters/managed-contextual-transition.mjs",name:"managed-contextual-transition.mjs",direct:false,edges:[
      ['import {bindManagedIdentity} from "./managed-identity-plan.mjs";',"managed-identity-plan.mjs"],
      ['import {bindManagedContextualReads} from "./managed-contextual-read.mjs";',"managed-contextual-read.mjs"]
    ]},
    {from:"../../packages/adapters/managed-contextual-create.mjs",name:"managed-contextual-create.mjs",direct:false,edges:[
      ['import {bindManagedIdentity} from "./managed-identity-plan.mjs";',"managed-identity-plan.mjs"],
      ['import {bindManagedContextualProfile} from "./managed-contextual-transition.mjs";',"managed-contextual-transition.mjs"],
      ['import {contextualValue,contextualValueTyped,contextualValueBounded,contextualValueStored,contextualValueSchemaMatches} from "./managed-contextual-value.mjs";',"managed-contextual-value.mjs"]
    ]},
    {from:"../../packages/adapters/managed-contextual-list.mjs",name:"managed-contextual-list.mjs",direct:false,edges:[
      ['import {bindManagedIdentity} from "./managed-identity-plan.mjs";',"managed-identity-plan.mjs"],
      ['import {bindManagedContextualLifecycle} from "./managed-contextual-create.mjs";',"managed-contextual-create.mjs"]
    ]},
    {from:"../../packages/adapters/managed-contextual-edit.mjs",name:"managed-contextual-edit.mjs",direct:false,edges:[
      ['import {bindManagedIdentity} from "./managed-identity-plan.mjs";',"managed-identity-plan.mjs"],
      ['import {bindManagedContextualDiscovery} from "./managed-contextual-list.mjs";',"managed-contextual-list.mjs"],
      ['import {contextualValue,contextualValueTyped,contextualValueBounded,contextualValueStored,contextualValueCurrent,contextualValueSchemaMatches} from "./managed-contextual-value.mjs";',"managed-contextual-value.mjs"]
    ]},
    {from:"../../packages/adapters/managed-contextual-value.mjs",name:"managed-contextual-value.mjs",direct:false,edges:[
      ['import {supportsDomainPattern} from "./domain-pattern.mjs";',"domain-pattern.mjs"]
    ]},
    {from:"../../packages/adapters/managed-contextual-reassign.mjs",name:"managed-contextual-reassign.mjs",direct:false,edges:[
      ['import {bindManagedIdentity} from "./managed-identity-plan.mjs";',"managed-identity-plan.mjs"],
      ['import {bindManagedContextualSurface} from "./managed-contextual-edit.mjs";',"managed-contextual-edit.mjs"]
    ]},
    {from:"../../packages/adapters/managed-contextual-profile.mjs",name:"managed-contextual-profile.mjs",direct:false,edges:[
      ['import {bindManagedIdentity} from "./managed-identity-plan.mjs";',"managed-identity-plan.mjs"],
      ['import {contextualValue,contextualValueTyped,contextualValueBounded,contextualValueStored,contextualValueCurrent,contextualValueSchemaMatches} from "./managed-contextual-value.mjs";',"managed-contextual-value.mjs"]
    ]},
    {from:"../../packages/adapters/managed-catalog.mjs",name:"managed-catalog.mjs",direct:false,edges:[
      ['import {bindManagedIdentity} from "./managed-identity-plan.mjs";',"managed-identity-plan.mjs"],
      ['import {contextualValue,contextualValueTyped,contextualValueBounded,contextualValueStored,contextualValueCurrent,contextualValueSchemaMatches} from "./managed-contextual-value.mjs";',"managed-contextual-value.mjs"]
    ]},
    {from:"../../packages/adapters/managed-record.mjs",name:"managed-record.mjs",direct:false,edges:[
      ['import {bindManagedIdentity} from "./managed-identity-plan.mjs";',"managed-identity-plan.mjs"],
      ['import {contextualValue,contextualValueTyped,contextualValueBounded,contextualValueStored,contextualValueCurrent,contextualValueSchemaMatches} from "./managed-contextual-value.mjs";',"managed-contextual-value.mjs"]
    ]},
    {from:"../../packages/adapters/managed-contextual-policy.mjs",name:"managed-contextual-policy.mjs",direct:true,edges:[
      ['import {assertManagedContextualReadSchema,managedContextualReadSql} from "./managed-contextual-read.mjs";',"managed-contextual-read.mjs"],
      ['import {assertManagedContextualTransitionSchema,managedContextualTransitionSql} from "./managed-contextual-transition.mjs";',"managed-contextual-transition.mjs"],
      ['import {assertManagedContextualCreateSchema,managedContextualCreateSql} from "./managed-contextual-create.mjs";',"managed-contextual-create.mjs"],
      ['import {assertManagedContextualListSchema,managedContextualListSql} from "./managed-contextual-list.mjs";',"managed-contextual-list.mjs"],
      ['import {assertManagedContextualEditSchema,managedContextualEditSql} from "./managed-contextual-edit.mjs";',"managed-contextual-edit.mjs"],
      ['import {bindManagedContextualRelations,assertManagedContextualReassignSchema,managedContextualReassignSql} from "./managed-contextual-reassign.mjs";',"managed-contextual-reassign.mjs"],
      ['import {bindManagedCatalogs,managedCatalogSql,assertManagedCatalogSchema,CATALOG_STATUSES,CATALOG_KINDS,CATALOG_KEY} from "./managed-catalog.mjs";',"managed-catalog.mjs"],
      ['import {bindManagedRecords,managedRecordSql,assertManagedRecordSchema,recordParents,RECORD_STATUSES,RECORD_KINDS,RECORD_KEY} from "./managed-record.mjs";',"managed-record.mjs"],
      ['import {bindManagedContextualProfiles,assertManagedContextualProfileSchema,assertManagedContextualUpsertSchema,managedContextualProfileSql,managedContextualUpsertSql} from "./managed-contextual-profile.mjs";',"managed-contextual-profile.mjs"]
    ]},
    {from:"../../packages/adapters/managed-transaction-log.mjs",name:"managed-transaction-log.mjs",direct:true,edges:[
      ['import {bindManagedIdentity} from "./managed-identity-plan.mjs";',"managed-identity-plan.mjs"],
      ['import {bindManagedContextualPolicy} from "./managed-contextual-policy.mjs";',"managed-contextual-policy.mjs"]
    ]},
    {from:"../../packages/adapters/account-relationships.mjs",name:"account-relationships.mjs",direct:true,edges:[]},
    {from:"../../packages/adapters/shared-access.mjs",name:"shared-access.mjs",direct:false,edges:[]},
    {from:"../../packages/adapters/guarded-write.mjs",name:"guarded-write.mjs",direct:false,edges:[
      ['import {sharedAccessPlan} from "./shared-access.mjs";',"shared-access.mjs"]
    ]},
    {from:"../../packages/adapters/owner-scope.mjs",name:"owner-scope.mjs",direct:true,edges:[
      ['import {composedEntity,composedReference,isGenericEdit,guardedWritePlan,namedRowPlans,referenceReads,sharedEntity} from "./guarded-write.mjs";',"guarded-write.mjs"]
    ]},
    {from:"../../packages/adapters/create-integer-bounds.mjs",name:"create-integer-bounds.mjs",direct:true,edges:[]},
    {from:"../../packages/adapters/protected-collection.mjs",name:"protected-collection.mjs",direct:true,edges:[]},
    {from:"../../packages/adapters/versioning.mjs",name:"versioning.mjs",direct:true,edges:[]},
    {from:"../../packages/adapters/document-reset.mjs",name:"document-reset.mjs",direct:true,edges:[
      ['import {assertNeutralScope} from "./protected-collection.mjs";',"protected-collection.mjs"]
    ]},
    {from:"../../packages/adapters/selected-read.mjs",name:"selected-read.mjs",direct:true,edges:[
      ['import {assertNeutralScope,directReadGrant,envelopeExpression} from "./protected-collection.mjs";',"protected-collection.mjs"]
    ]},
    {from:"../../packages/adapters/windowed-distinct-aggregate.mjs",name:"windowed-distinct-aggregate.mjs",direct:true,edges:[
      ["import {assertNeutralScope,directReadGrant} from './protected-collection.mjs';","protected-collection.mjs"]
    ]},
    {from:"../../packages/adapters/ranked-transaction-plan.mjs",name:"ranked-transaction-plan.mjs",direct:false,edges:[
      ['import {rankedIdentitySelection} from "./selected-read.mjs";',"selected-read.mjs"],
      ['import {assertNeutralScope,directReadGrant} from "./protected-collection.mjs";',"protected-collection.mjs"],
      ['import {integerBinaryRange,compileIntegerBinary,compileIntegerConditional} from "./integer-expression.mjs";',"integer-expression.mjs"],
      ['import {bindIntegerAssignment} from "./integer-effect.mjs";',"integer-effect.mjs"],
      ['import {bindRowAssignment} from "./row-effect.mjs";',"row-effect.mjs"],
      ['import {planEffectOrder} from "./effect-composition.mjs";',"effect-composition.mjs"]
    ]},
    {from:"../../packages/adapters/ranked-command-candidate.mjs",name:"ranked-command-candidate.mjs",direct:false,edges:[
      ['import {rankedTransactionPlan,exactMinorUnits} from "./ranked-transaction-plan.mjs";',"ranked-transaction-plan.mjs"],
      ['import {assertNeutralScope,directReadGrant} from "./protected-collection.mjs";',"protected-collection.mjs"],
      ['import {bindRowCreate} from "./row-effect.mjs";',"row-effect.mjs"]
    ]},
    {from:"../../packages/adapters/ranked-command-wire.mjs",name:"ranked-command-wire.mjs",direct:true,edges:[
      ['import {bindRankedCommand} from "./ranked-command-candidate.mjs";',"ranked-command-candidate.mjs"]
    ]},
    {from:"../../packages/adapters/exact-decimal.mjs",name:"exact-decimal.mjs",direct:false,edges:[]},
    {from:"../../packages/adapters/ranked-collection-plan.mjs",name:"ranked-collection-plan.mjs",direct:false,edges:[
      ['import {rankedIdentitySelection} from "./selected-read.mjs";',"selected-read.mjs"],
      ['import {bindIntegerAssignment} from "./integer-effect.mjs";',"integer-effect.mjs"],
      ['import {compileIntegerBinary} from "./integer-expression.mjs";',"integer-expression.mjs"],
      ['import {conditionalAdjustment,exactMinorUnits} from "./ranked-transaction-plan.mjs";',"ranked-transaction-plan.mjs"],
      ['import {assertDecimalField} from "./exact-decimal.mjs";',"exact-decimal.mjs"],
      ['import {INTEGER_EXPRESSION_LIMIT} from "./integer-expression.mjs";',"integer-expression.mjs"],
      ['import {assertNeutralScope,directReadGrant} from "./protected-collection.mjs";',"protected-collection.mjs"],
      ['import {bindRowCreate} from "./row-effect.mjs";',"row-effect.mjs"],
      ['import {planEffectOrder} from "./effect-composition.mjs";',"effect-composition.mjs"]
    ]},
    {from:"../../packages/adapters/ranked-collection-command.mjs",name:"ranked-collection-command.mjs",direct:true,edges:[
      ['import {rankedAuthoredCollectionPlan,assertRankedSequenceCollectionRequest} from "./ranked-collection-plan.mjs";',"ranked-collection-plan.mjs"]
    ]},
    {from:"../../packages/adapters/deferred-jobs.mjs",name:"deferred-jobs.mjs",direct:false,edges:[
      ['import {resetPlans} from "./document-reset.mjs";',"document-reset.mjs"]
    ]},
    {from:"../../packages/adapters/partitioned-pending-plan.mjs",name:"partitioned-pending-plan.mjs",direct:false,edges:[
      ['import {assertNeutralScope,directReadGrant} from "./protected-collection.mjs";',"protected-collection.mjs"],
      ['import {bindRowDelete,bindRowAssignment} from "./row-effect.mjs";',"row-effect.mjs"],
      ['import {assertDecimalField} from "./exact-decimal.mjs";',"exact-decimal.mjs"],
      ['import {exactMinorUnits} from "./ranked-transaction-plan.mjs";',"ranked-transaction-plan.mjs"]
    ]},
    {from:"../../packages/adapters/partitioned-pending-job.mjs",name:"partitioned-pending-job.mjs",direct:true,edges:[
      ['import {partitionedPendingEffects} from "./partitioned-pending-plan.mjs";',"partitioned-pending-plan.mjs"],
      ['import {assertNeutralScope,directReadGrant} from "./protected-collection.mjs";',"protected-collection.mjs"],
      ['import {JOB_STATES} from "./deferred-jobs.mjs";',"deferred-jobs.mjs"],
      ['import {bindRankedCollectionCommand} from "./ranked-collection-command.mjs";',"ranked-collection-command.mjs"]
    ]},
    {from:"../../packages/adapters/read-response.mjs",name:"read-response.mjs",direct:false,edges:[
      ['import {isGenericEdit} from "./guarded-write.mjs";',"guarded-write.mjs"],
      ['import {protectedCollectionPlans} from "./protected-collection.mjs";',"protected-collection.mjs"],
      ['import {selectedReadPlans} from "./selected-read.mjs";',"selected-read.mjs"],
      ['import {accountRelationshipPlans} from "./account-relationships.mjs";',"account-relationships.mjs"],
      ['import {selfOnlyAccount} from "./account-profile.mjs";',"account-profile.mjs"],
      ['import {compileOwnerScopes,resourceTagPlans,resourceMembershipPlans,resourceChildrenPlans,resourceTagListPlans,resourceFeedPlans} from "./owner-scope.mjs";',"owner-scope.mjs"]
    ]},
    {from:"../../packages/adapters/exact-table.mjs",name:"exact-table.mjs",direct:true,edges:[]},
    {from:"../../packages/adapters/integer-expression.mjs",name:"integer-expression.mjs",direct:false,edges:[]},
    {from:"../../packages/adapters/projection-dataflow.mjs",name:"projection-dataflow.mjs",direct:false,edges:[
      ['import {INTEGER_EXPRESSION_LIMIT} from "./integer-expression.mjs";',"integer-expression.mjs"]
    ]},
    {from:"../../packages/adapters/integer-effect.mjs",name:"integer-effect.mjs",direct:false,edges:[
      ['import {integerBinaryRange,INTEGER_EXPRESSION_LIMIT} from "./integer-expression.mjs";',"integer-expression.mjs"]
    ]},
    {from:"../../packages/adapters/batch-increment.mjs",name:"batch-increment.mjs",direct:true,edges:[
      ['import {bindIntegerAdjustment} from "./integer-effect.mjs";',"integer-effect.mjs"],
      ['import {compileGuardedInt32Difference} from "./integer-expression.mjs";',"integer-expression.mjs"]
    ]},
    {from:"../../packages/adapters/relation-selection.mjs",name:"relation-selection.mjs",direct:false,edges:[
      ['import {ownedLookup} from "./batch-increment.mjs";',"batch-increment.mjs"]
    ]},
    {from:"../../packages/adapters/related-collection-candidate.mjs",name:"related-collection-candidate.mjs",direct:true,edges:[
      ['import {bindRelationSelection,plainRelationField as plain} from "./relation-selection.mjs";',"relation-selection.mjs"],
      ['import {compileGuardedInt32Difference} from "./integer-expression.mjs";',"integer-expression.mjs"],
      ['import {assertIntegerCollectionGraph,batchIncrementPlans,integerCollectionBody} from "./batch-increment.mjs";',"batch-increment.mjs"]
    ]},
    {from:"../../packages/adapters/row-effect.mjs",name:"row-effect.mjs",direct:false,edges:[]},
    {from:"../../packages/adapters/effect-composition.mjs",name:"effect-composition.mjs",direct:false,edges:[
      ['import {bindRowCreate,bindRowDelete,bindRowAssignment} from "./row-effect.mjs";',"row-effect.mjs"]
    ]},
    {from:"../../packages/adapters/create-details.mjs",name:"create-details.mjs",direct:false,edges:[]},
    {from:"../../packages/adapters/owned-collection-mutation-candidate.mjs",name:"owned-collection-mutation-candidate.mjs",direct:true,edges:[
      ['import {assertCreateDetails} from "./create-details.mjs";',"create-details.mjs"],
      ['import {bindRowCreate,bindRowDelete,bindRowAssignment} from "./row-effect.mjs";',"row-effect.mjs"],
      ['import {planEffectOrder} from "./effect-composition.mjs";',"effect-composition.mjs"],
      ['import {assertIntegerCollectionGraph} from "./batch-increment.mjs";',"batch-increment.mjs"]
    ]},
    {from:"../../packages/adapters/ordered-replay.mjs",name:"ordered-replay.mjs",direct:false,edges:[]},
    {from:"../../packages/adapters/atomic-command.mjs",name:"atomic-command.mjs",direct:true,edges:[
      ['import {compileExactTable} from "./exact-table.mjs";',"exact-table.mjs"],
      ['import {compileIntegerBinary,compileIntegerConditional,INTEGER_EXPRESSION_LIMIT} from "./integer-expression.mjs";',"integer-expression.mjs"],
      ['import {bindProjectionSum,planProjectionDataflow} from "./projection-dataflow.mjs";',"projection-dataflow.mjs"],
      ['import {bindIntegerAssignment} from "./integer-effect.mjs";',"integer-effect.mjs"],
      ['import {bindRowCreate,bindRowAssignment} from "./row-effect.mjs";',"row-effect.mjs"],
      ['import {planEffectOrder} from "./effect-composition.mjs";',"effect-composition.mjs"],
      ['import {compileOrderedReplayPair} from "./ordered-replay.mjs";',"ordered-replay.mjs"]
    ]}
  ];
  let verifierSource=checkedInput(verifier,"Passport verifier").toString("utf8");
  const runtime=join(root,"protocolia-passport-runtime");mkdirSync(runtime);
  for(const {from,name,direct,edges} of dependencies){
    const quoted=JSON.stringify(from);
    if(verifierSource.split(quoted).length!==(direct?2:1))throw Error("Unreviewed Passport dependency import");
    const dep=checkedInput(resolve(dirname(verifier),from),"Passport dependency");
    let inspected=dep.toString("utf8");
    // Exact, reviewed edge within the same sealed runtime directory.
    for(const [edge,target] of edges){
      if(inspected.split(edge).length!==2||!dependencies.some(d=>d.name===target))throw Error("Missing reviewed Passport planner dependency");
      inspected=inspected.replace(edge,"");
    }
    if(/^\s*(?:import\s|export\s.*\sfrom\s)/m.test(inspected)||/\bimport\s*\(/.test(inspected))throw Error("Unreviewed Passport dependency edge");
    writeFileSync(join(runtime,name),dep,{flag:"wx"});
    if(direct)verifierSource=verifierSource.replace(quoted,JSON.stringify("./protocolia-passport-runtime/"+name));
  }
  writeFileSync(join(root,"protocolia-passport-verify.mjs"),verifierSource,{flag:"wx"});
  const sourceVerifier=resolve(dirname(fileURLToPath(import.meta.url)),
    "contract-source-snapshot.mjs");
  writeFileSync(join(root,"protocolia-contract-source-verify.mjs"),
    checkedInput(sourceVerifier,"TypeSpec source verifier"),{flag:"wx"});
  writeFileSync(join(root,"AGENTS.md"),[
    "# Generated ProtocolIA application","",
    "Start with PROJECT_HANDOFF.md, then passport/PROJECT_PASSPORT.md and",
    "passport/AGENTS.md for architecture, capabilities, decisions and limits.",
    "The reviewed TypeSpec contract is the source of truth. IR, OpenAPI,",
    "backend, UI and Passport are generated artifacts covered by an ownership seal.",
    "Use the commands in PROJECT_HANDOFF.md to verify and rebuild the application.",
    "Make contract changes in a separate source workspace. Keep application",
    "extensions in extensions/ and local credentials in .env.",
    "Use the repository's verified evolution procedure for an existing database.",
    "Record unresolved business decisions in the decision ledger before claiming coverage.",""
  ].join("\n"),{flag:"wx"});
  const passportCommand="node protocolia-passport-verify.mjs verify --ir protocolia-contract-ir.json --out passport"+
    (reqPath?" --requirements protocolia-passport-inputs/requirements.json":"")+
    (decisionPath?" --decisions protocolia-passport-inputs/decisions.json":"");
  writeFileSync(join(root,"PROJECT_HANDOFF.md"),[
    "# ProtocolIA application handoff","",
    "This folder contains generated code, canonical contract bytes, and an",
    "IR-derived Passport. Local SHA-256 consistency is NOT authenticated approval.","",
    "## Begin without any prior chats","",
    "1. Read passport/PROJECT_PASSPORT.md and passport/AGENTS.md.",
    "2. Verify the TypeSpec source: node protocolia-contract-source-verify.mjs verify protocolia-contract-source protocolia-contract-source.lock.json",
    "3. From this application directory, verify documents: "+passportCommand,
    "4. Read protocolia-build.json for the target, compiler versions and contract hashes.",
    "5. Inspect protocolia-contract-source/contracts/*.tsp and tspconfig.yaml.",
    "6. Copy the contract-source folder to a separate new project, then use a",
    "   compatible pinned ProtocolIA toolchain to rebuild and test both targets.",
    "7. Do NOT alter this sealed generated tree in place or call a build a safe",
    "   database migration. Keep business questions UNKNOWN until approved.",
    "8. Independently verify HTTP, PostgreSQL, browser, data preservation and",
    "   migration/rollback before accepting a change or deployment.","",
    "No production IAM, legal compliance, settlement or independent agent",
    "performance is attested by these artifacts.",""
  ].join("\n")+"\n",{flag:"wx"});
  return {
    status:"GENERATED_PORTABLE_INTEGRITY_ONLY",
    irSha256:verified.irSha256,
    requirementsProvided:!!reqPath,
    decisionsProvided:!!decisionPath,
    files:verified.files,
    contractSource
  };
}
