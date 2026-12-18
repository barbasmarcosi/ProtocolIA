package dev.protocolia.modular;

import jakarta.servlet.DispatcherType;
import jakarta.servlet.http.HttpServletRequest;
import java.net.URLDecoder;
import java.sql.SQLException;
import java.math.BigDecimal;
import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.DataAccessException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.security.core.Authentication;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.server.ResponseStatusException;

@RestController
public class DomainRuntime {
  private final NamedParameterJdbcTemplate jdbc;
  private final NamedParameterJdbcTemplate providerIngressJdbc;
  public DomainRuntime(NamedParameterJdbcTemplate jdbc) {
    this.jdbc=jdbc;
    String user=System.getenv().getOrDefault("PROTOCOLIA_PROVIDER_INGRESS_JDBC_USER","");
    String password=System.getenv().getOrDefault("PROTOCOLIA_PROVIDER_INGRESS_JDBC_PASSWORD","");
    if(user.isEmpty()!=password.isEmpty())
      throw new IllegalStateException("Provider ingress requires both DB user and password");
    if(user.isEmpty()) {
      this.providerIngressJdbc=jdbc; // Legacy sandbox mode, never bank authority.
      return;
    }
    String runtimeUser=System.getenv().getOrDefault("PROTOCOLIA_JDBC_USER","");
    String migrationUser=System.getenv().getOrDefault("PROTOCOLIA_MIGRATION_JDBC_USER","");
    String url=System.getenv().getOrDefault("PROTOCOLIA_JDBC_URL","");
    if(!Manifest.PROVIDER_INBOX_ENABLED||
       !"true".equals(System.getenv("PROTOCOLIA_PROVIDER_SANDBOX_ENABLED"))||
       !"demo".equals(System.getenv("PROTOCOLIA_AUTH_MODE"))||
       "migrate".equals(System.getenv("PROTOCOLIA_EXECUTION_MODE"))||
       user.equals(runtimeUser)||user.equals(migrationUser)||
       password.length()<16||!url.startsWith("jdbc:postgresql://"))
      throw new IllegalStateException("Unsafe or unsupported provider ingress SQL identity");
    // Dedicated unpooled connections: no application transaction, migration,
    // session or other domain handler can accidentally borrow this identity.
    var isolated=new NamedParameterJdbcTemplate(
      new DriverManagerDataSource(url,user,password));
    String principal=isolated.queryForObject("SELECT current_user",Map.of(),String.class);
    String ordinaryPrincipal=jdbc.queryForObject("SELECT current_user",Map.of(),String.class);
    if(!user.equals(principal)||principal.equals(ordinaryPrincipal))
      throw new IllegalStateException("Provider ingress DB principal mismatch");
    // Both SQL connections must satisfy the complete reviewed capability
    // matrix, including candidate/lifecycle and all three immutable journals.
    // Checking only the inbox writer allowed partially drifted roles to boot.
    String[] writers={
      "public.protocolia_record_provider_envelope_digest(text,text,text)",
      "public.protocolia_record_provider_receipt_candidate(text,text,text,text,text,numeric)",
      "public.protocolia_record_provider_lifecycle_observation(text,text,text,text,text,text,numeric,numeric,text)"
    };
    String[] projections={
      "public.protocolia_provider_lifecycle_causal_projection(text)",
      "public.protocolia_provider_receipt_integrity_projection(text)"
    };
    String[] journals={
      "public.protocolia_provider_envelope_inbox",
      "public.protocolia_provider_receipt_candidate",
      "public.protocolia_provider_lifecycle_observation"
    };
    for(var role:new NamedParameterJdbcTemplate[]{jdbc,isolated}){
      boolean isIngress=role==isolated;
      String other=isIngress?ordinaryPrincipal:principal;
      Boolean elevated=role.queryForObject(
        "SELECT rolsuper OR rolcreaterole OR rolcreatedb OR rolreplication OR rolbypassrls "+
        "FROM pg_roles WHERE rolname=current_user",Map.of(),Boolean.class);
      Boolean schemaCreate=role.queryForObject(
        "SELECT has_schema_privilege(current_user,'public','CREATE')",
        Map.of(),Boolean.class);
      Boolean crossMember=role.queryForObject(
        "SELECT pg_has_role(current_user,CAST(:other AS name),'MEMBER')",
        Map.of("other",other),Boolean.class);
      Boolean noMemberships=role.queryForObject(
        "SELECT NOT EXISTS (SELECT 1 FROM pg_auth_members m "+
        "JOIN pg_roles me ON me.oid=m.member WHERE me.rolname=current_user)",
        Map.of(),Boolean.class);
      Boolean noDelegates=role.queryForObject(
        "SELECT NOT EXISTS (SELECT 1 FROM pg_roles r WHERE r.rolname<>current_user "+
        "AND NOT r.rolsuper AND pg_has_role(r.oid,"+
        "(SELECT oid FROM pg_roles WHERE rolname=current_user),'MEMBER'))",
        Map.of(),Boolean.class);
      if(!Boolean.FALSE.equals(elevated)||!Boolean.FALSE.equals(schemaCreate)||
         !Boolean.FALSE.equals(crossMember)||!Boolean.TRUE.equals(noMemberships)||
         !Boolean.TRUE.equals(noDelegates))
        throw new IllegalStateException("Provider SQL role is privileged or inherits another process identity");
      for(String signature:writers){
        Boolean allowed=role.queryForObject(
          "SELECT has_function_privilege(current_user,CAST(:signature AS regprocedure),'EXECUTE')",
          Map.of("signature",signature),Boolean.class);
        if(!Boolean.valueOf(isIngress).equals(allowed))
          throw new IllegalStateException("Provider writer ACL drift: "+signature);
      }
      for(String signature:projections){
        Boolean allowed=role.queryForObject(
          "SELECT has_function_privilege(current_user,CAST(:signature AS regprocedure),'EXECUTE')",
          Map.of("signature",signature),Boolean.class);
        if(!Boolean.valueOf(!isIngress).equals(allowed))
          throw new IllegalStateException("Provider projection ACL drift: "+signature);
      }
      for(String journal:journals){
        Boolean tableAllowed=role.queryForObject(
          "SELECT has_table_privilege(current_user,CAST(:journal AS regclass),"+
          "'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')",
          Map.of("journal",journal),Boolean.class);
        Boolean columnAllowed=role.queryForObject(
          "SELECT has_any_column_privilege(current_user,CAST(:journal AS regclass),"+
          "'SELECT,INSERT,UPDATE,REFERENCES')",
          Map.of("journal",journal),Boolean.class);
        if(!Boolean.FALSE.equals(tableAllowed)||!Boolean.FALSE.equals(columnAllowed))
          throw new IllegalStateException("Provider direct journal ACL drift: "+journal);
      }
    }
    this.providerIngressJdbc=isolated;
    System.out.println("PROTOCOLIA_SPRING_PROVIDER_INGRESS_PRINCIPAL_READY");
  }

  // GEN-7: a refusal because the actor does not own the row.
  static final class OwnerRefusal extends ResponseStatusException {
    OwnerRefusal(){super(HttpStatus.FORBIDDEN);}
  }
  private static final class InvalidInputField extends ResponseStatusException {
    final String field;
    final String code;
    final String wireCode;
    // GEN-7: every independent field issue of one input, for a declared body
    // that lists issues; the other renderings keep this first issue only.
    List<String[]> all;
    InvalidInputField(String field,String code) {this(HttpStatus.BAD_REQUEST,field,code,code);}
    InvalidInputField(String field,String code,String wireCode) {this(HttpStatus.BAD_REQUEST,field,code,wireCode);}
    InvalidInputField(HttpStatus status,String field,String code,String wireCode) {
      super(status,"Validation failed");this.field=field;this.code=code;this.wireCode=wireCode;
    }
  }
  // A lost or unreachable database is a server-side outcome with an unknown
  // commit state. Answer it explicitly: rethrown, the driver's EOFException
  // cause reads to Spring MVC as a client disconnect, and the request ends as
  // an empty 200 that a client would take for an acknowledgement.
  static boolean databaseUnavailable(Throwable ex){
    int depth=0;
    for(Throwable cause=ex;cause!=null&&depth<32;cause=cause.getCause(),depth++){
      if(cause instanceof org.springframework.dao.DataAccessResourceFailureException||
         cause instanceof org.springframework.transaction.CannotCreateTransactionException||
         cause instanceof java.sql.SQLTransientConnectionException)return true;
      if(cause instanceof java.sql.SQLException sql&&sql.getSQLState()!=null&&sql.getSQLState().startsWith("08"))return true;
    }
    return false;
  }
  static ResponseEntity<Map<String,Object>> databaseUnavailableResponse(){
    return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).header("Cache-Control","no-store")
      .body(Map.of("statusCode",503,"message","Database unavailable"));
  }
  @ExceptionHandler(org.springframework.transaction.TransactionException.class)
  ResponseEntity<Map<String,Object>> transactionUnavailable(org.springframework.transaction.TransactionException ex){
    if(databaseUnavailable(ex))return databaseUnavailableResponse();
    throw ex;
  }
  // S24 document revisions are decided by PostgreSQL triggers.
  @ExceptionHandler(DataAccessException.class)
  ResponseEntity<Map<String,Object>> revision(DataAccessException ex){
    if(databaseUnavailable(ex))return databaseUnavailableResponse();
    if(constraintSqlState(ex,"PZ412"))return ResponseEntity.status(412).body(Map.of("statusCode",412,"message","Stale document revision"));
    if(constraintSqlState(ex,"PZ428"))return ResponseEntity.status(428).body(Map.of("statusCode",428,"message","Document revision required"));
    throw ex;
  }

  // S27c: an external contract may declare the exact error body
  // ({"errors":{"field":["code"]}}) and status of its refusals.
  static Manifest.Op errorOperation(HttpServletRequest request){
    Manifest.Op matched=null;
    for(var op:Manifest.OPS){
      if(!op.method().equals(request.getMethod()))continue;
      String pattern=op.path().replaceAll("\\{[A-Za-z][A-Za-z0-9_]*\\}","([^/]+)");
      if(Pattern.compile("^"+pattern+"$").matcher(request.getRequestURI()).matches()){matched=op;break;}
    }
    return matched;
  }
  static Manifest.ErrorBody declaredErrorBody(HttpServletRequest request,int status){
    var matched=errorOperation(request);
    if(matched==null)return null;
    var bodies=Manifest.ERROR_BODIES.get(matched.name());
    if(bodies==null)return null;
    for(var body:bodies)if(body.fields()==null&&body.status()==status)return body;
    // A validation refusal is 400 internally; the contract may publish it as 422.
    if(status==400)for(var body:bodies)if(body.fields()==null&&body.status()==422)return body;
    return null;
  }
  // GEN-7: a refusal raised before the controller (security filters).
  static boolean writeShaped(HttpServletRequest request,jakarta.servlet.http.HttpServletResponse response,int status,String message) throws java.io.IOException{
    var shaped=shapedErrorBody(errorOperation(request),defaultRefusal(status));
    if(shaped==null)return false;
    var entity=DomainRuntime.<Object>shapedResponse(shaped,request.getRequestURI(),message,List.of());
    response.setStatus(shaped.status());response.setHeader("Cache-Control","no-store");
    if(entity.getBody()!=null){response.setContentType("application/json");new tools.jackson.databind.ObjectMapper().writeValue(response.getOutputStream(),entity.getBody());}
    return true;
  }
  // GEN-7: a declared body may answer one refusal cause with its own shape.
  static String defaultRefusal(int status){
    return switch(status){case 400,422->"validation";case 401->"unauthenticated";case 403->"forbidden";case 404->"missing";case 409->"conflict";default->null;};
  }
  static Manifest.ErrorBody shapedErrorBody(Manifest.Op op,String cause){
    if(op==null||cause==null)return null;
    for(var body:Manifest.ERROR_BODIES.getOrDefault(op.name(),List.of()))if(body.fields()!=null&&cause.equals(body.cause()))return body;
    return null;
  }
  static <T> ResponseEntity<T> shapedResponse(Manifest.ErrorBody body,String path,String message,List<String[]> issues){
    if(body.fields().isEmpty())return ResponseEntity.status(body.status()).build();
    var out=new java.util.LinkedHashMap<String,Object>();
    var phrase=HttpStatus.resolve(body.status());
    for(var f:body.fields()){
      if(f.role()==null){out.put(f.name(),f.value());continue;}
      switch(f.role()){
        case "status"->out.put(f.name(),body.status());
        case "reason"->out.put(f.name(),phrase==null?"Request refused":phrase.getReasonPhrase());
        case "message"->out.put(f.name(),body.messages().stream().filter(m->m.key().equals(f.name())&&body.cause().equals(m.code())).map(Manifest.ErrorMessage::message).findFirst().orElse(message));
        case "path"->out.put(f.name(),path);
        case "timestamp"->out.put(f.name(),java.time.Instant.now().toString());
        default->{
          var list=new ArrayList<String>();
          for(var issue:issues){
            var rule=body.messages().stream().filter(m->m.key().equals(issue[0])&&(issue[2].equals(m.code())||issue[1].equals(m.code()))).findFirst()
              .or(()->body.messages().stream().filter(m->m.key().equals("*")&&(issue[2].equals(m.code())||issue[1].equals(m.code()))).findFirst());
            list.add(rule.map(Manifest.ErrorMessage::message).orElse(issue[0]+" - "+issue[2]));
          }
          if(list.isEmpty())list.add(message);
          out.put(f.name(),list);
        }
      }
    }
    @SuppressWarnings("unchecked") T typed=(T)out;
    return ResponseEntity.status(body.status()).body(typed);
  }

  private static boolean hasWireMessages(Manifest.Op op,int status){return Manifest.ERROR_BODIES.getOrDefault(op.name(),List.of()).stream().anyMatch(b->b.status()==status&&!b.messages().isEmpty());}
  private static InvalidInputField accountUniqueIssue(Manifest.Entity e,Manifest.Op op,Throwable ex){
    if(Manifest.ACCOUNT==null||!Manifest.ACCOUNT.entity().equals(e.name())||!hasWireMessages(op,409))return null;
    for(Throwable cause=ex;cause!=null;cause=cause.getCause())if(cause instanceof org.postgresql.util.PSQLException pg&&"23505".equals(pg.getSQLState())&&pg.getServerErrorMessage()!=null){
      String constraint=pg.getServerErrorMessage().getConstraint();
      for(var f:e.fields())if(f.unique()&&!f.name().equals(e.identity())&&e.table().length()+f.column().length()+5<=63&&(e.table()+"_"+f.column()+"_key").equals(constraint)&&Manifest.ERROR_BODIES.get(op.name()).stream().anyMatch(b->b.status()==409&&b.messages().stream().anyMatch(m->f.name().equals(m.key())&&"duplicate".equals(m.code()))))return new InvalidInputField(HttpStatus.CONFLICT,f.name(),"duplicate","duplicate");
    }
    return null;
  }
  static Manifest.ErrorMessage errorDefault(Manifest.ErrorBody declared,HttpServletRequest request,int status){
    if(status==401){
      String code=request.getHeader("Authorization")==null?"missing_token":"invalid_token";
      for(var rule:declared.messages())if(code.equals(rule.code())&&!rule.key().equals("*"))return rule;
    }
    for(var rule:declared.messages())if(rule.code()==null)return rule;
    return null;
  }
  static Map<String,Object> errorPayload(Manifest.ErrorBody declared,HttpServletRequest request,int status,String fallback){
    var rule=errorDefault(declared,request,status);
    return Map.of(declared.envelope(),Map.of(rule==null?"base":rule.key(),List.of(rule==null?fallback:rule.message())));
  }
  @ExceptionHandler(ResponseStatusException.class)
  public ResponseEntity<Map<String,Object>> handleDeclaredStatus(ResponseStatusException error,HttpServletRequest request){
    var shaped=shapedErrorBody(errorOperation(request),error instanceof OwnerRefusal?"owner":defaultRefusal(error.getStatusCode().value()));
    if(shaped!=null)return shapedResponse(shaped,request.getRequestURI(),error.getReason()!=null?error.getReason():"Request refused",List.of());
    var declared=declaredErrorBody(request,error.getStatusCode().value());
    if(declared==null){
      // GEN-3: the canonical error body of the contract ({message}, as in
      // NestJS); reasons are generation-time constants, never request data.
      int code=error.getStatusCode().value();
      var phrase=HttpStatus.resolve(code);
      return ResponseEntity.status(code).headers(error.getHeaders()).body(Map.of("statusCode",code,
        "message",error.getReason()!=null?error.getReason():phrase!=null?phrase.getReasonPhrase():"Request refused"));
    }
    return ResponseEntity.status(declared.status()).body(errorPayload(declared,request,error.getStatusCode().value(),error.getReason()==null?"Request refused":error.getReason()));
  }
  @ExceptionHandler(InvalidInputField.class)
  public ResponseEntity<Map<String,Object>> handleInvalidInputField(InvalidInputField error,HttpServletRequest request) {
    var shaped=shapedErrorBody(errorOperation(request),defaultRefusal(error.getStatusCode().value()));
    if(shaped!=null)return shapedResponse(shaped,request.getRequestURI(),"Validation failed",error.all!=null?error.all:List.<String[]>of(new String[]{error.field,error.code,error.wireCode}));
    var declared=declaredErrorBody(request,error.getStatusCode().value());
    if(declared!=null){
      var exact=declared.messages().stream().filter(m->error.wireCode.equals(m.code())&&error.field.equals(m.key())).findFirst();
      var wire=exact.orElseGet(()->declared.messages().stream().filter(m->error.wireCode.equals(m.code())&&m.key().equals("*")).findFirst().orElse(null));
      if(wire==null)wire=declared.messages().stream().filter(m->error.code.equals(m.code())&&(error.field.equals(m.key())||m.key().equals("*"))).findFirst().orElse(null);
      return ResponseEntity.status(declared.status()).body(Map.of(
        declared.envelope(),Map.of(error.field,List.of(wire==null?error.code:wire.message()))));
    }
    return ResponseEntity.status(error.getStatusCode()).body(Map.of(
      "statusCode",error.getStatusCode().value(),"message","Validation failed",
      "issues",List.of(Map.of("field",error.field,"code",error.code))));
  }

  // Opt-in worker. Failed ticks are retried in later polls using durable rows.
  @Scheduled(fixedDelayString="${PROTOCOLIA_ALERT_INTERVAL_MS:60000}",
             initialDelayString="${PROTOCOLIA_ALERT_INITIAL_DELAY_MS:2000}")
  public void tickOverdueInbox() {
    if(!Manifest.HAS_OVERDUE_RULES ||
        !"true".equals(System.getenv("PROTOCOLIA_ALERT_WORKER_ENABLED"))) return;
    try {
      var result=jdbc.queryForMap(
        "SELECT enqueued,dispatched FROM protocolia_tick_notifications(:asOf,:batch)",
        Map.of("asOf",OffsetDateTime.now(),"batch",25));
      System.out.println("PROTOCOLIA_ALERT_TICK "+result);
    } catch(RuntimeException error) {
      System.err.println("PROTOCOLIA_ALERT_TICK_FAILED "+error.getClass().getSimpleName());
    }
  }

  @GetMapping("/api/_protocolia/auth/config")
  public Map<String,Object> browserAuth(){return SecurityConfig.bffEnabled()?Map.of("mode","bff","enabled",true):SecurityConfig.browserAuthConfig();}

  @GetMapping("/health")
  public Map<String, String> health() { return Map.of("status", "UP"); }

  // Deliberately demo-only. This records authenticated envelope digests, not money.
  @PostMapping("/api/_protocolia/provider/sandbox/inbox")
  public ResponseEntity<Map<String,String>> receiveSandboxProvider(
      HttpServletRequest request) throws java.io.IOException {
    return processSandboxProvider(request,0);
  }

  @PostMapping("/api/_protocolia/provider/sandbox/receipt-candidate")
  public ResponseEntity<Map<String,String>> receiveSandboxReceiptCandidate(
      HttpServletRequest request) throws java.io.IOException {
    return processSandboxProvider(request,1);
  }

  @PostMapping("/api/_protocolia/provider/sandbox/lifecycle-observation")
  public ResponseEntity<Map<String,String>> receiveSandboxLifecycle(
      HttpServletRequest request) throws java.io.IOException {
    return processSandboxProvider(request,2);
  }

  private ResponseEntity<Map<String,String>> processSandboxProvider(
      HttpServletRequest request,int mode) throws java.io.IOException {
    if(!Manifest.PROVIDER_INBOX_ENABLED||!"true".equals(System.getenv("PROTOCOLIA_PROVIDER_SANDBOX_ENABLED")))
      throw new ResponseStatusException(HttpStatus.NOT_FOUND,"Sandbox ingress disabled");
    if(!"demo".equals(System.getenv("PROTOCOLIA_AUTH_MODE")))
      throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,"Sandbox forbidden outside demo");
    var keys=ProviderWebhookVerifier.parseSandboxKeys(
      System.getenv("PROTOCOLIA_PROVIDER_SANDBOX_KEY_HEX"),
      System.getenv("PROTOCOLIA_PROVIDER_SANDBOX_KEYS"));
    if(keys==null)
      throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,"Sandbox keys unavailable");
    // Avoid @RequestBody byte[]: MVC would materialize an unbounded untrusted
    // body before the 64 KiB application check. Bound Content-Length and
    // chunked/unknown-length streams before authentication or SQL.
    if(!"application/json".equals(request.getContentType())||
       request.getContentLengthLong()>65536)
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid raw provider body");
    byte[] rawBody=request.getInputStream().readNBytes(65537);
    if(rawBody.length<1||rawBody.length>65536)
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid raw provider body");
    String[] names={"X-ProtocolIA-Key-Id","X-ProtocolIA-Timestamp",
      "X-ProtocolIA-Event-Id","X-ProtocolIA-Signature"};
    for(String name:names){
      var values=java.util.Collections.list(request.getHeaders(name));
      if(values.size()!=1)
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Missing or duplicate provider header");
    }
    var verified=ProviderWebhookVerifier.verify(
      mode==1?"receipt-candidate":mode==2?"lifecycle-observation":"inbox",
      request.getHeader(names[0]),request.getHeader(names[1]),
      request.getHeader(names[2]),request.getHeader(names[3]),rawBody,
      keys,
      java.time.Instant.now().getEpochSecond());
    if(verified==null)
      throw new ResponseStatusException(HttpStatus.UNAUTHORIZED,"Invalid provider signature");
    String outcome;
    try{
      String query="SELECT protocolia_record_provider_envelope_digest(:provider,:event,:digest)";
      var args=new MapSqlParameterSource().addValue("provider","sandbox_provider")
        .addValue("event",verified.eventId()).addValue("digest",verified.payloadSha256());
      if(mode==1){
        // Strict canonical signed ASCII JSON prevents duplicate keys and ambiguous claims.
        String raw=new String(rawBody,StandardCharsets.UTF_8);
        var matcher=Pattern.compile(
          "\\{\\\"version\\\":\\\"receipt-candidate\\.v1\\\",\\\"receiptId\\\":\\\"([A-Za-z0-9_-]{1,128})\\\",\\\"orderId\\\":\\\"([A-Za-z0-9_-]{1,128})\\\",\\\"amount\\\":\\\"((?:0|[1-9][0-9]{0,11})\\.[0-9]{2})\\\"\\}"
        ).matcher(raw);
        if(!matcher.matches()||"0.00".equals(matcher.group(3)))
          throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid canonical receipt candidate");
        query="SELECT protocolia_record_provider_receipt_candidate("+
          ":provider,:event,:digest,:receipt,:orderId,CAST(:amount AS NUMERIC))";
        args.addValue("receipt",matcher.group(1)).addValue("orderId",matcher.group(2))
          .addValue("amount",matcher.group(3));
      }
      if(mode==2){
        // Exact signed canonical ASCII JSON; no duplicate or injected keys.
        // Reported phases are observations, not verified bank settlement.
        String raw=new String(rawBody,StandardCharsets.UTF_8);
        var matcher=Pattern.compile("\\{\"version\":\"lifecycle-observation\\.v1\",\"candidateEventId\":\"([A-Za-z0-9_-]{8,128})\",\"receiptId\":\"([A-Za-z0-9_-]{1,128})\",\"orderId\":\"([A-Za-z0-9_-]{1,128})\",\"amount\":\"((?:0|[1-9][0-9]{0,11})\\.[0-9]{2})\",\"sequence\":\"([1-9][0-9]{0,9})\",\"phase\":\"(reported_pending|reported_success|reported_failure|reported_reversal)\"\\}").matcher(raw);
        if(!matcher.matches()||"0.00".equals(matcher.group(4)))
          throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid canonical lifecycle observation");
        query="SELECT protocolia_record_provider_lifecycle_observation("+
          ":provider,:event,:digest,:candidate,:receipt,:orderId,"+
          "CAST(:amount AS NUMERIC),CAST(:sequence AS NUMERIC),:phase)";
        args.addValue("candidate",matcher.group(1)).addValue("receipt",matcher.group(2))
          .addValue("orderId",matcher.group(3)).addValue("amount",matcher.group(4))
          .addValue("sequence",matcher.group(5)).addValue("phase",matcher.group(6));
      }
      outcome=providerIngressJdbc.queryForObject(query,args,String.class);
    }catch(DataAccessException error){
      if(constraintSqlState(error,"40001"))
        throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,"Retry provider inbox",error);
      if(constraintSqlState(error,"23514")||constraintSqlState(error,"22003"))
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid receipt candidate",error);
      throw error;
    }
    HttpStatus status=switch(outcome){
      case "stored" -> HttpStatus.ACCEPTED;
      case "duplicate" -> HttpStatus.OK;
      case "conflict","mismatch" -> HttpStatus.CONFLICT;
      case "missing" -> HttpStatus.NOT_FOUND;
      default -> throw new IllegalStateException("Unexpected provider inbox outcome");
    };
    return ResponseEntity.status(status).header("Cache-Control","no-store")
      .body(Map.of("outcome",outcome));
  }

  // Only a signed resource-server JWT or isolated demo principal grants
  // a tenant identity. A request header/body/path cannot nominate a tenant.
  // GEN-7: a public row may carry the integer key of another publicly read row
  // under a restricting reference (every generated reference restricts).
  private static boolean publicReference(Manifest.Field f){
    return "int32".equals(f.type())&&f.referenceTarget()!=null&&Manifest.OPS.stream().anyMatch(o->o.entity().equals(f.referenceTarget())&&o.kind().equals("get")&&o.capability().equals("public"));
  }
  private boolean tenantEntity(Manifest.Entity e){
    return (Manifest.ATOMIC_COMMAND!=null&&Manifest.ATOMIC_COMMAND.scopeColumns().containsKey(e.name()))||Manifest.OPS.stream().anyMatch(op->op.entity().equals(e.name())&&
      op.kind().equals("create")&&
      op.capability().equals(e.name().toLowerCase(java.util.Locale.ROOT)+".write.tenant"));
  }
  private String scopeColumn(Manifest.Entity e){
    return Manifest.ATOMIC_COMMAND==null?"protocolia_tenant_id":Manifest.ATOMIC_COMMAND.scopeColumns().getOrDefault(e.name(),"protocolia_tenant_id");
  }
  static String verifiedTenant(Authentication user){
    String raw=null;
    if(user instanceof org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken jwt)
      raw=jwt.getToken().getClaimAsString("protocolia_tenant");
    else if("true".equals(System.getenv("PROTOCOLIA_ALLOW_DEMO_AUTH"))&&user!=null){
      String name=user.getName();
      if(name.equals(System.getenv("PROTOCOLIA_MANAGER_USERNAME")))
        raw=System.getenv("PROTOCOLIA_TEST_TENANT_MANAGER");
      else if(name.equals(System.getenv("PROTOCOLIA_READER_USERNAME")))
        raw=System.getenv("PROTOCOLIA_TEST_TENANT_READER");
      else if(name.equals(System.getenv("PROTOCOLIA_SCOPED_USERNAME")))
        raw=System.getenv("PROTOCOLIA_TEST_TENANT_SCOPED");
    }
    if(raw==null||!raw.matches("[a-z][a-z0-9_-]{1,63}"))
      throw new ResponseStatusException(HttpStatus.UNAUTHORIZED,"Verified organization identity required");
    return raw;
  }
  private String currentTenant(Manifest.Entity e){
    if(!tenantEntity(e))return null;
    var attrs=org.springframework.web.context.request.RequestContextHolder.getRequestAttributes();
    Object tenant=attrs instanceof org.springframework.web.context.request.ServletRequestAttributes data?
      data.getRequest().getAttribute("protocolia.verifiedTenant"):null;
    if(!(tenant instanceof String id)||!id.matches("[a-z][a-z0-9_-]{1,63}"))
      throw new ResponseStatusException(HttpStatus.UNAUTHORIZED,"Missing verified organization context");
    return id;
  }

  // Platform-authenticated capability discovery; only server authorities are trusted.
  @GetMapping("/api/_protocolia/me")
  public Map<String, Object> session(Authentication user,HttpServletRequest request) {
    if (user == null || !user.isAuthenticated())
      throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
    SecurityConfig.verifyOidcIdentity(request,user);
    if(Manifest.ATOMIC_COMMAND!=null)verifiedTenant(user);
    var declared=java.util.stream.Stream.of(Manifest.READ_CAPABILITIES,
        Manifest.WRITE_CAPABILITIES,Manifest.AUDIT_CAPABILITIES,
        Manifest.ASSIGN_CAPABILITIES,Manifest.FIELD_READ_CAPABILITIES)
        .flatMap(java.util.List::stream).collect(java.util.stream.Collectors.toSet());
    return Map.of("username",user.getName(),
      "capabilities",user.getAuthorities().stream().map(a->a.getAuthority())
        .filter(declared::contains).distinct().sorted().toList());
  }

  // GEN-1: the operator names existing accounts (primary login values) that
  // receive the declared bootstrap role at startup; nothing else assigns it
  // outside an administrative operation.
  @org.springframework.context.event.EventListener(org.springframework.boot.context.event.ApplicationReadyEvent.class)
  public void bootstrapAccountRoles(){
    String raw=System.getenv().getOrDefault("PROTOCOLIA_ACCOUNT_BOOTSTRAP","");
    if(raw.isBlank())return;
    var roles=Manifest.ACCOUNT_ROLES;
    if(Manifest.ACCOUNT==null||roles==null||roles.bootstrap()==null)throw new IllegalStateException("PROTOCOLIA_ACCOUNT_BOOTSTRAP requires a declared bootstrap role");
    var logins=java.util.Arrays.stream(raw.split(",",-1)).map(String::trim).toList();
    if(logins.size()>16||logins.stream().anyMatch(v->v.isEmpty()||v.codePointCount(0,v.length())>255||v.indexOf(0)>=0))throw new IllegalStateException("Invalid PROTOCOLIA_ACCOUNT_BOOTSTRAP");
    int changed=jdbc.update("UPDATE "+Manifest.ACCOUNT.table()+" SET "+roles.column()+"=:bootstrap WHERE "+Manifest.ACCOUNT.loginColumn()+" IN (:logins) AND "+roles.column()+"=:initial",
      new MapSqlParameterSource().addValue("bootstrap",roles.bootstrap()).addValue("logins",logins).addValue("initial",roles.initial()));
    System.out.println("PROTOCOLIA_ACCOUNT_BOOTSTRAP_APPLIED "+changed);
  }
  // GEN-1: change an account's declared role or remove an account. The actor's
  // role is re-read under a row lock; an account never administers itself.
  private ResponseEntity<Object> accountAdministration(Manifest.Op op,String key,Map<String,Object> body,Map<String,String> query,Authentication user,HttpServletRequest request){
    var p=Manifest.ACCOUNT_ADMIN.get(op.name());
    if(user==null||!user.getName().equals(request.getAttribute("protocolia.verifiedLocalAccount")))throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
    if(user.getAuthorities().stream().noneMatch(a->a.getAuthority().equals(op.capability())))throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    if(!query.isEmpty())throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Unexpected query");
    if(key==null||key.isEmpty()||key.codePointCount(0,key.length())>255||key.indexOf(0)>=0)throw new ResponseStatusException(HttpStatus.NOT_FOUND);
    String value=p.value();
    if(p.kind().equals("accountRole")&&value==null){
      if(body==null||body.size()!=1||!(body.get(p.input()) instanceof String chosen)||!p.roles().contains(chosen))throw new InvalidInputField(p.input(),"invalid_value");
      value=chosen;
    }else if(body!=null&&!body.isEmpty())throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Unexpected input");
    var args=new MapSqlParameterSource().addValue("actor",user.getName()).addValue("key",key);
    var locked=jdbc.queryForList(p.sql().get("lock"),args);
    var actor=locked.stream().filter(r->user.getName().equals(String.valueOf(r.get("id")))).findFirst().orElse(null);
    List<String> grants=actor==null?null:Manifest.ACCOUNT_ROLES==null?Manifest.ACCOUNT.capabilities():Manifest.ACCOUNT_ROLES.grants().get(String.valueOf(actor.get("role")));
    if(grants==null||!grants.contains(op.capability()))throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    var target=jdbc.queryForList(p.sql().get("target"),args);
    if(target.isEmpty())throw new ResponseStatusException(HttpStatus.NOT_FOUND);
    String targetId=String.valueOf(target.get(0).get("id"));
    if(targetId.equals(user.getName()))throw new ResponseStatusException(HttpStatus.FORBIDDEN,"An account cannot administer itself");
    args.addValue("target",targetId);
    try{
      if(p.kind().equals("accountRole"))jdbc.update(p.sql().get("change"),args.addValue("value",value));
      else{
        jdbc.queryForList(p.sql().get("guard"),args);
        if(Boolean.TRUE.equals(jdbc.queryForList(p.sql().get("owned"),args).get(0).get("owned")))throw new ResponseStatusException(HttpStatus.CONFLICT,"Account still owns records");
        jdbc.update(p.sql().get("tombstone"),args);
        jdbc.update(p.sql().get("remove"),args);
      }
    }catch(org.springframework.dao.DataIntegrityViolationException error){
      throw new ResponseStatusException(HttpStatus.CONFLICT,"Account still owns records");
    }
    if(p.status()==204)return ResponseEntity.noContent().header("Cache-Control","no-store").build();
    return ResponseEntity.ok().header("Cache-Control","no-store").body(new java.util.LinkedHashMap<String,Object>(p.acknowledgment()));
  }

  // F4: the shared level the current operation needs to read a row (@accessLevel raises it).
  private static final ThreadLocal<Integer> READ_LEVEL=ThreadLocal.withInitial(()->1);
  @Transactional
  @RequestMapping("/api/**")
  public ResponseEntity<Object> dispatch(
      HttpServletRequest request,
      @RequestBody(required = false) Map<String, Object> rawBody,
      @RequestParam Map<String, String> query,
      Authentication user) {
    READ_LEVEL.set(1);
    Manifest.Op matched = null;
    String publicKey = null;
    String adjustmentKey = null;
    String parentKey = null;
    for (var op : Manifest.OPS) {
      if (!op.method().equals(request.getMethod())) continue;
      String pattern = op.path().replaceAll("\\{[A-Za-z][A-Za-z0-9_]*\\}", "([^/]+)");
      Matcher matcher = Pattern.compile("^" + pattern + "$").matcher(request.getRequestURI());
      if (matcher.matches()) {
        matched = op;
        if (matcher.groupCount() > 0) publicKey = URLDecoder.decode(matcher.group(1), StandardCharsets.UTF_8);
        if (Set.of("lookupExactAdjustment","resourceChildDelete").contains(matched.kind()) && matcher.groupCount() == 2)
          adjustmentKey = URLDecoder.decode(matcher.group(2), StandardCharsets.UTF_8);
        // GEN-4: a parent or link named on the path comes first; a keyed row follows it.
        var scopedQuery=Manifest.QUERIES.get(op.name());
        if (Manifest.PARENT_SCOPES.containsKey(op.name()) || scopedQuery!=null&&scopedQuery.scope()!=null) {
          parentKey = publicKey;
          publicKey = matcher.groupCount() == 2 ? URLDecoder.decode(matcher.group(2), StandardCharsets.UTF_8) : null;
        }
        break;
      }
    }
    if (matched == null) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
    // One-property request envelope ({"user":{...}}): the operation sees its content.
    final Manifest.AccountOp accountOp = Manifest.ACCOUNT_OPS.get(matched.name());
    final Map<String, Object> body = unwrapEnvelope(accountOp, rawBody);
    if (matched.kind().equals("login")) return accountLogin(matched, accountOp, body, query,request);
    if(Set.of("managedContextCreate","managedContextList","managedTransactionLog","managedContextEdit","managedContextReassign","managedContextProfile","managedContextUpsert","managedCatalogCreate","managedCatalogView","managedCatalogList","managedCatalogEdit","managedCatalogDelete","managedRecordCreate","managedRecordView","managedRecordList","managedRecordEdit","managedRecordDelete").contains(matched.kind()))return managedContextCommand(matched,body,query,request,user);
    if(Set.of("managedContextRead","managedContextTransition").contains(matched.kind()))return managedContextRead(matched,body,query,request,user);
    if(Set.of("managedAdminView","managedAdminList","managedAdminUpdate","managedAdminDelete").contains(matched.kind()))return managedAdministration(matched,body,query,request,user);
    if(Set.of("managedPasswordResetRequest","managedPasswordResetComplete").contains(matched.kind()))return managedPasswordReset(matched,body,query);
    if(Set.of("managedProvision","managedLogout","managedPasswordChange").contains(matched.kind()))return managedMutation(matched,body,query,request,user);
    if (matched.kind().equals("create") && accountOp != null && accountOp.password() != null)
      return accountSignUp(matched, accountOp, body, query);
    if(Manifest.ACCOUNT_PROJECTIONS.containsKey(matched.name()))return accountProjection(matched,publicKey,body,query,user,request);
    if(Manifest.ACCOUNT_ADMIN.containsKey(matched.name()))return accountAdministration(matched,publicKey,rawBody,query,user,request);
    Manifest.Op authorized = matched;
    var ownLevel=Manifest.ACCESS_LEVELS.get(authorized.name());
    READ_LEVEL.set(ownLevel!=null&&(ownLevel.level()==2||ownLevel.level()==3)?ownLevel.level():1);
    if((Set.of("currentAccount","updateAccount").contains(authorized.kind())||(!authorized.capability().equals("public")&&Manifest.LOCAL_ACCOUNT_OWNERS.contains(authorized.entity())))&&(user==null||!user.getName().equals(request.getAttribute("protocolia.verifiedLocalAccount"))))
      throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
    if (!authorized.capability().equals("public") &&
        (user == null || user.getAuthorities().stream().noneMatch(a -> a.getAuthority().equals(authorized.capability())))) {
      throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    }
    requireIntegerPath(matched,publicKey);
    if (matched.exactReverse()!=null && (user==null || user.getAuthorities().stream()
        .noneMatch(a -> a.getAuthority().equals(authorized.exactReverse().parentWriteCapability()))))
      throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    if (matched.exactDebit()!=null && (user==null || user.getAuthorities().stream()
        .noneMatch(a -> a.getAuthority().equals(authorized.exactDebit().parentWriteCapability()))))
      throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    if (matched.reserve()!=null && (user==null || user.getAuthorities().stream()
        .noneMatch(a -> a.getAuthority().equals(authorized.reserve().stockWriteCapability()))))
      throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    if (matched.moveUnits()!=null && (user==null || user.getAuthorities().stream()
        .noneMatch(a -> a.getAuthority().equals(authorized.moveUnits().parentWriteCapability()))))
      throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    if (matched.moveBatch()!=null && (user==null || user.getAuthorities().stream()
        .noneMatch(a -> a.getAuthority().equals(authorized.moveBatch().parentWriteCapability()))))
      throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    if (matched.createDetails()!=null && (user==null || user.getAuthorities().stream()
        .noneMatch(a -> a.getAuthority().equals(authorized.createDetails().childWriteCapability()))))
      throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    if (matched.reverseBatch()!=null && (user==null || user.getAuthorities().stream()
        .noneMatch(a -> a.getAuthority().equals(authorized.reverseBatch().parentWriteCapability()))))
      throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    if (matched.reverseUnits()!=null && (user==null || user.getAuthorities().stream()
        .noneMatch(a -> a.getAuthority().equals(authorized.reverseUnits().parentWriteCapability()))))
      throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    if (matched.kind().equals("reconcileExact")) {
      var plan=Manifest.EXACT_RECONCILIATIONS.get(matched.name());
      if(plan==null || user==null || user.getAuthorities().stream().noneMatch(a ->
          a.getAuthority().equals(plan.childReadCapability())))
        throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    }
    if (matched.kind().equals("sumDetails")) {
      var plan=Manifest.DETAIL_SUMS.get(matched.name());
      if(plan==null || user==null || user.getAuthorities().stream().noneMatch(a ->
          a.getAuthority().equals(plan.childReadCapability())))
        throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    }
    if (matched.kind().equals("sumRelated")) {
      var plan=Manifest.RELATED_SUMS.get(matched.name());
      if(plan==null || user==null || user.getAuthorities().stream().noneMatch(a ->
          a.getAuthority().equals(plan.childReadCapability())))
        throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    }
    if (matched.release()!=null && (user==null || user.getAuthorities().stream()
        .noneMatch(a -> a.getAuthority().equals(authorized.release().stockWriteCapability()))))
      throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    Manifest.Entity entity = Manifest.ENTITIES.stream().filter(e -> e.name().equals(authorized.entity())).findFirst()
        .orElseThrow(() -> new IllegalStateException("Unresolved entity in generated manifest"));
    // S24: the expected document revision for the database triggers, local
    // to this request's transaction; an absent header reaches them as '' (428).
    if(Manifest.PRECONDITION_OPS.contains(authorized.name())){
      String header=request.getHeader("If-Match");
      String expected="";
      if(header!=null){
        if(!header.matches("\"[1-9][0-9]{0,9}\"")||Long.parseLong(header.substring(1,header.length()-1))>2147483647L)
          throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Expected a strong If-Match document revision");
        expected=header.substring(1,header.length()-1);
      }
      jdbc.queryForList("SELECT set_config('protocolia.if_match',:expected,true)",Map.of("expected",expected));
    }
    Manifest.ResetPlan reset=Manifest.RESETS.get(authorized.name());
    if(reset!=null){
      if(user==null||reset.requiredWrites().stream().anyMatch(c->user.getAuthorities().stream().noneMatch(a->a.getAuthority().equals(c))))
        throw new ResponseStatusException(HttpStatus.FORBIDDEN);
      if(!query.isEmpty()||!reset.functionName().matches("pia_reset_[0-9]{1,4}"))throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
      try{
        var rows=jdbc.queryForList("SELECT public."+reset.functionName()+"(:key)::text AS result",Map.of("key",publicKey));
        var data=new tools.jackson.databind.json.JsonMapper().readValue((String)rows.get(0).get("result"),Map.class);
        var response=ResponseEntity.ok().header("Cache-Control","no-store");
        if(data.get("documentVersion") instanceof Number number)response=response.header("ETag","\""+number.intValue()+"\"");
        if(data.get("documentVersion") instanceof Number number)response=response.header("X-ProtocolIA-Document-Version",String.valueOf(number.intValue()));
        return response.body(data);
      }catch(DataAccessException ex){
        if(constraintSqlState(ex,"PZ404"))throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        throw ex;
      }
    }
    var ranked=Manifest.RANKED_TRANSACTIONS.get(authorized.name());
    if(ranked!=null){
      if(!Set.of("rankedTransaction","rankedCollectionTransaction","partitionedPendingJob").contains(authorized.kind())||user==null||Manifest.ATOMIC_COMMAND!=null||
         !System.getenv().getOrDefault("PROTOCOLIA_TENANT_SQL_ROUTING","").isEmpty()||
         ranked.requiredCapabilities().stream().anyMatch(c->user.getAuthorities().stream().noneMatch(a->a.getAuthority().equals(c))))
        throw new ResponseStatusException(HttpStatus.FORBIDDEN);
      if(body==null||!query.isEmpty())throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
      return ResponseEntity.status("partitionedPendingJob".equals(authorized.kind())?202:200).header("Cache-Control","no-store").header("Vary","Authorization").body(rankedTransaction(ranked,body));
    }
    Manifest.SelectedRead selection=Manifest.SELECTED_READS.get(authorized.name());
    if(selection!=null){
      if(!Set.of("selectOne","windowedDistinctAggregate").contains(authorized.kind())||user==null)throw new ResponseStatusException(HttpStatus.FORBIDDEN);
      if(selection.requiredReads().stream().anyMatch(c->user.getAuthorities().stream().noneMatch(a->a.getAuthority().equals(c))))
        throw new ResponseStatusException(HttpStatus.FORBIDDEN);
      if(entity.ownerField()!=null||entity.ownerRelation()!=null||Manifest.ATOMIC_COMMAND!=null||tenantEntity(entity)||entity.fields().stream().anyMatch(f->f.readCapability()!=null))
        throw new ResponseStatusException(HttpStatus.FORBIDDEN);
      // Criteria: query parameters (GET) or the JSON body of a read-only POST.
      boolean fromBody=selection.source().equals("body");
      if(fromBody&&(!query.isEmpty()||body==null))throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
      // The alternative whose parameters are exactly the ones present (S27).
      var present=new java.util.TreeSet<String>(fromBody?body.keySet():query.keySet());
      Manifest.SelectedAlternative chosen=selection.alternatives().stream()
        .filter(a->new java.util.TreeSet<String>(a.parameters().stream().map(Manifest.SelectedParameter::name).toList()).equals(present))
        .findFirst().orElseThrow(()->new ResponseStatusException(HttpStatus.BAD_REQUEST));
      var arguments=new MapSqlParameterSource();
      for(var parameter:chosen.parameters()){
        String value;
        if(fromBody){
          Object raw=body.get(parameter.name());
          if(parameter.type().equals("int32")){
            if(!(raw instanceof Integer||raw instanceof Long))throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
            long n=((Number)raw).longValue();
            if(n<parameter.min()||n>parameter.max())throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
            arguments.addValue(parameter.name(),(int)n);continue;
          }
          if(!(raw instanceof String text))throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
          value=text;
        }else{
          String[] values=request.getParameterValues(parameter.name());
          if(values==null||values.length!=1)throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
          value=values[0];
        }
        if(parameter.type().equals("int32")){
          if(!value.matches("-?[0-9]{1,10}"))throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
          long n=Long.parseLong(value);
          if(n<parameter.min()||n>parameter.max())throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
          arguments.addValue(parameter.name(),(int)n);
        }else{
          int length=value.codePointCount(0,value.length());
          if(length<parameter.minLength()||length>parameter.maxLength()||value.indexOf(0)>=0)throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
          arguments.addValue(parameter.name(),value);
        }
      }
      var rows=jdbc.queryForList(chosen.sql(),arguments);
      if(rows.isEmpty())throw new ResponseStatusException(HttpStatus.NOT_FOUND);
      if(authorized.kind().equals("windowedDistinctAggregate")!=chosen.position().equals("windowed"))throw new ResponseStatusException(HttpStatus.FORBIDDEN);
      if(chosen.position().equals("windowed")&&(rows.size()!=1||!(rows.get(0).get("missing_count") instanceof Number count)||count.intValue()!=0||!(rows.get(0).get("result") instanceof String)))throw new ResponseStatusException(HttpStatus.CONFLICT);
      // "only" never discloses one of several matches.
      if(chosen.position().equals("only")&&((Number)rows.get(0).get("matched")).intValue()!=1)
        throw new ResponseStatusException(HttpStatus.CONFLICT);
      var data=new tools.jackson.databind.json.JsonMapper().readValue((String)rows.get(0).get("result"),Map.class);
      return ResponseEntity.ok().header("Cache-Control","no-store").body(data);
    }
    List<String> relatedReads=Manifest.RELATED_READ_CAPABILITIES.get(authorized.name());
    if(relatedReads!=null){
      if(user==null||relatedReads.stream().anyMatch(c->user.getAuthorities().stream().noneMatch(a->a.getAuthority().equals(c))))throw new ResponseStatusException(HttpStatus.FORBIDDEN);
      String sql=Manifest.RELATED_READ_SQL.get(authorized.name());
      if(sql==null||!Set.of("get","view").contains(authorized.kind())||entity.ownerField()!=null||entity.ownerRelation()!=null||Manifest.ATOMIC_COMMAND!=null||tenantEntity(entity)||entity.fields().stream().anyMatch(f->f.readCapability()!=null))throw new ResponseStatusException(HttpStatus.FORBIDDEN);
      if(!query.isEmpty())throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
      var rows=jdbc.queryForList(sql,new MapSqlParameterSource().addValue("key",publicKey));
      if(rows.isEmpty())throw new ResponseStatusException(HttpStatus.NOT_FOUND);
      var data=new tools.jackson.databind.json.JsonMapper().readValue((String)rows.get(0).get("result"),Map.class);
      return ResponseEntity.ok().header("Cache-Control","no-store").body(data);
    }
    if(authorized.kind().equals("compute"))return compute(authorized,rawBody,query,user);
    if(authorized.kind().equals("keyAvailable")){
      var k=Manifest.KEY_AVAILABILITY.get(authorized.name());
      if(k==null)throw new ResponseStatusException(HttpStatus.FORBIDDEN);
      if(!authorized.capability().equals("public")&&(user==null||user.getAuthorities().stream().noneMatch(a->a.getAuthority().equals(authorized.capability()))))throw new ResponseStatusException(HttpStatus.FORBIDDEN);
      String value=query.get(k.parameter());
      if(query.size()!=1||value==null||request.getParameterValues(k.parameter())==null||request.getParameterValues(k.parameter()).length!=1||body!=null&&!body.isEmpty())throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Unexpected input");
      int length=value.codePointCount(0,value.length());
      if(length<k.minLength()||length>k.maxLength()||value.indexOf(0)>=0)throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid "+k.parameter());
      var rows=jdbc.queryForList(k.sql(),new MapSqlParameterSource().addValue("value",value,java.sql.Types.VARCHAR));
      var response=ResponseEntity.ok().header("Cache-Control","no-store");
      if(!authorized.capability().equals("public"))response.header("Vary","Authorization");
      return response.body(Map.of(k.response(),Boolean.TRUE.equals(rows.get(0).get("available"))));
    }
    if(authorized.kind().equals("resourceTagList")){
      String sql=Manifest.RELATED_READ_SQL.get(authorized.name());
      if(!authorized.capability().equals("public")||sql==null)throw new ResponseStatusException(HttpStatus.FORBIDDEN);
      if(!query.isEmpty()||body!=null&&!body.isEmpty())throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
      var rows=jdbc.queryForList(sql,new MapSqlParameterSource());
      var data=new tools.jackson.databind.json.JsonMapper().readValue((String)rows.get(0).get("result"),Map.class);
      return ResponseEntity.ok().header("Cache-Control","no-store").body(data);
    }
    if(Manifest.RESOURCE_CHILDREN.containsKey(authorized.name()))return resourceChildrenOperation(authorized,publicKey,adjustmentKey,body,query,user,request);
    if(authorized.capability().equals("public")||authorized.kind().equals("resourceFeed")){
      String relatedSql=Manifest.RELATED_READ_SQL.get(authorized.name());
      if(authorized.kind().equals("resourceFeed")&&(authorized.capability().equals("public")||relatedSql==null||!"local-account".equals(Manifest.PRINCIPAL_READ_ISSUERS.get(authorized.name()))||user==null||!user.getName().equals(request.getAttribute("protocolia.verifiedLocalAccount"))))throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
      if(!Set.of("get","listPage","resourceFeed").contains(authorized.kind())||privateOwner(entity)||
          entity.ownerRelation()!=null||Manifest.ATOMIC_COMMAND!=null||tenantEntity(entity)||
          entity.fields().stream().anyMatch(f->f.readCapability()!=null||(f.referenceTarget()!=null&&relatedSql==null&&!publicReference(f))))
        throw new ResponseStatusException(HttpStatus.FORBIDDEN);
      if(authorized.kind().equals("get")&&!query.isEmpty())throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
      if(relatedSql!=null){
        var args=new MapSqlParameterSource();
        if(authorized.kind().equals("get"))args.addValue("key",publicKey);
        else{
          var filters=Manifest.RELATED_READ_FILTERS.getOrDefault(authorized.name(),List.of());
          var allowed=new java.util.HashSet<String>(Set.of("limit","offset"));
          for(var filter:filters)allowed.add(filter.parameter());
          if(!allowed.containsAll(query.keySet()))throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
          for(var key:query.keySet())if(request.getParameterValues(key)==null||request.getParameterValues(key).length!=1)throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
          int limit,offset;
          try{limit=Integer.parseInt(query.getOrDefault("limit",String.valueOf(authorized.limitDefault())));
            offset=Integer.parseInt(query.getOrDefault("offset",String.valueOf(authorized.offsetDefault())));}
          catch(NumberFormatException ex){throw new ResponseStatusException(HttpStatus.BAD_REQUEST);}
          if(limit<authorized.limitMin()||limit>authorized.limitMax()||offset<0||offset>authorized.offsetMax())throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
          args.addValue("limit",limit).addValue("offset",offset);
          for(int i=0;i<filters.size();i++){
            var f=filters.get(i);String value=query.get(f.parameter());
            if(value!=null&&(value.codePointCount(0,value.length())<f.minLength()||value.codePointCount(0,value.length())>f.maxLength()||value.indexOf(0)>=0))throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
            args.addValue("filter"+i,value,java.sql.Types.VARCHAR);
          }
        }
        String principalIssuer=Manifest.PRINCIPAL_READ_ISSUERS.get(authorized.name());
        if(principalIssuer!=null){
          String principal=null;
          if(request.getHeader("Authorization")!=null&&user==null)throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
          if("local-account".equals(principalIssuer)){
            if(request.getHeader("Authorization")!=null){
              if(!(request.getAttribute("protocolia.verifiedLocalAccount") instanceof String id)||user==null||!id.equals(user.getName())||id.indexOf(0)>=0)throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
              principal=id;
            }
          }else if(user!=null){
            if(!(user instanceof org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken jwt)||!jwt.isAuthenticated()||
               jwt.getToken().getIssuer()==null||!principalIssuer.equals(jwt.getToken().getIssuer().toString()))
              throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
            principal=jwt.getToken().getSubject();
            if(principal==null||principal.indexOf(0)>=0)throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
          }
          args.addValue("principal",principal,java.sql.Types.VARCHAR);
        }
        var rows=jdbc.queryForList(relatedSql,args);
        if(rows.isEmpty())throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        var data=new tools.jackson.databind.json.JsonMapper().readValue((String)rows.get(0).get("result"),Map.class);
        var response=ResponseEntity.ok().header("Cache-Control","no-store");
        if(principalIssuer!=null)response.header("Vary","Authorization");
        return response.body(data);
      }
      Object data=authorized.kind().equals("get")?row(entity,publicKey):page(entity,wireQuery(authorized,query),authorized,null,false,null);
      // GEN-7: a declared page wire applies to an anonymous page as to any other.
      Object payload=readResponse(authorized,data);
      var wirePage=Manifest.WIRE_PAGES.get(authorized.name());
      if(wirePage!=null)payload=wirePageBody(wirePage,payload);
      return ResponseEntity.ok().header("Cache-Control","no-store").body(payload);
    }
    if(tenantEntity(entity))request.setAttribute("protocolia.verifiedTenant",verifiedTenant(user));
    if(Manifest.RESOURCE_MEMBERSHIPS.containsKey(authorized.name())){
      if(!query.isEmpty()||body!=null&&!body.isEmpty())throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Unexpected membership input");
      return ResponseEntity.ok().header("Cache-Control","no-store").header("Vary","Authorization").body(resourceMembershipMutation(authorized,publicKey,user.getName()));
    }
    if(Manifest.PROJECTED_MUTATIONS.containsKey(authorized.name())){
      if(!query.isEmpty())throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Unexpected query");
      Object payload=projectedResourceMutation(entity,authorized,publicKey,body,user.getName());
      return ResponseEntity.status(authorized.kind().equals("create")?createdStatus(authorized.name()):200).header("Cache-Control","no-store").header("Vary","Authorization").body(payload);
    }
    // GEN-4: a parent named on the path needs its read grant and must exist; a
    // keyed row must belong to it (404 otherwise); a create takes the reference
    // from the path, never from the body. The reference is immutable and row
    // identities are never reused, so this check cannot race with the write.
    Map<String,Object> createBody=body;
    var parentScope=Manifest.PARENT_SCOPES.get(matched.name());
    if(parentScope!=null){
      if(parentScope.requiredRead().stream().anyMatch(c->user.getAuthorities().stream().noneMatch(a->a.getAuthority().equals(c))))
        throw new ResponseStatusException(HttpStatus.FORBIDDEN,"Missing parent read authority");
      Object parent=pathKey(parentKey,parentScope.parameter(),parentScope.type(),parentScope.minLength(),parentScope.maxLength(),parentScope.min(),parentScope.max(),parentScope.pattern());
      if(parentScope.member()!=null){
        if(jdbc.queryForList(parentScope.member(),new MapSqlParameterSource().addValue("id",keyValue(entity,publicKey)).addValue("parent",parent)).size()!=1)
          throw new ResponseStatusException(HttpStatus.NOT_FOUND);
      }else{
        if(body!=null&&body.containsKey(parentScope.field()))throw new InvalidInputField(parentScope.field(),"server_managed");
        var found=jdbc.queryForList(parentScope.resolve(),new MapSqlParameterSource().addValue("parent",parent));
        if(found.size()!=1)throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        if(body!=null){createBody=new LinkedHashMap<>(body);createBody.put(parentScope.field(),found.get(0).get("k"));}
      }
    }
    // GEN-5: a state flipped by a transition starts at its default. GEN-7: a
    // client that states that very default is not choosing another state.
    if(matched.kind().equals("create")&&body!=null)for(String name:Manifest.TRANSITION_STATES.getOrDefault(entity.name(),List.of())){
      Object stated=Manifest.TRANSITION_DEFAULTS.get(entity.name()+"."+name);
      if(body.containsKey(name)&&(stated==null||!stated.equals(body.get(name))))throw new InvalidInputField(name,"server_managed");
    }
    // GEN-5: naming a row through a reference needs that row's read grant.
    if(matched.kind().equals("create")&&body!=null)for(var r:Manifest.CREATE_READS.getOrDefault(entity.name(),List.of()))
      if(body.containsKey(r.field())&&!granted(user,r.capability()))throw new ResponseStatusException(HttpStatus.FORBIDDEN,"Missing reference read authority");
    // F2: and, when the reference says so, the authority to write that row.
    if(matched.kind().equals("create")&&body!=null)namedRowAuthority(entity,Manifest.NAMED_ROWS.getOrDefault(entity.name(),List.of()),body,user);
    // F4: a document locks the records it updates before reading them under a
    // shared lock, so two documents on one record wait instead of deadlocking.
    var documentPlan=Manifest.DOCUMENTS.get(matched.name());
    if(documentPlan!=null&&body!=null)for(var lock:documentPlan.locks()){
      Object value=body.get(lock.get(0));
      if(value instanceof Integer||value instanceof String)jdbc.queryForList(lock.get(1),new MapSqlParameterSource().addValue("value",value));
    }
    // F2: and, under shared access, the level the reference states on the named record.
    var shared=Manifest.SHARED_ACCESS.get(entity.name());
    if(matched.kind().equals("create")&&body!=null&&shared!=null){
      // F4: an operation's own level (@accessLevel) raises what the reached record needs.
      var own=Manifest.ACCESS_LEVELS.get(matched.name());
      sharedNamedAuthority(entity,shared.named().stream().map(r->own!=null&&r.field().equals(own.field())?new Manifest.SharedNamed(r.field(),r.lock(),r.override(),Math.max(r.need(),own.level())):r).toList(),body,user);
      if(shared.tree()!=null&&body.get(shared.tree().field())!=null)treeMove(shared.tree(),body.get(shared.tree().field()),null);
    }
    // F4: a document (a row and its lines) with its derivations, or a
    // recomputation, run by its PostgreSQL function in one transaction.
    var document=Manifest.DOCUMENTS.get(matched.name());
    String recompute=Manifest.RECOMPUTES.get(matched.name());
    if(document!=null||recompute!=null){
      Object out=document!=null?createDocument(entity,document,body,user):recompute(entity,recompute,publicKey,user);
      return ResponseEntity.status(document!=null?201:200).header("Cache-Control","no-store").body(withCallerLevel(entity,shared,out,user));
    }
    var guarded=Manifest.GUARDED_WRITES.get(matched.name());
    Object result;
    var review=Manifest.REVIEWS.get(entity.name());
    boolean reviewer=review!=null&&user.getAuthorities().stream().anyMatch(a->a.getAuthority().equals(review.decide()));
    if(review!=null&&matched.kind().equals("transition")&&(!reviewer||
        user.getAuthorities().stream().noneMatch(a->a.getAuthority().equals(review.read()))))
      throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    var batch=Manifest.BATCHES.get(matched.name());
    if(batch!=null){
      var items=batchWrite(entity,matched,batch,body,user);
      if(batch.mode().equals("delete"))return ResponseEntity.noContent().build();
      var out=new LinkedHashMap<String,Object>();
      out.put("items",items);
      return ResponseEntity.status(200).body(withCallerLevel(entity,shared,out,user));
    }
    if(guarded!=null){
      Object parent=parentScope==null?null:pathKey(parentKey,parentScope.parameter(),parentScope.type(),parentScope.minLength(),parentScope.maxLength(),parentScope.min(),parentScope.max(),parentScope.pattern());
      result=guardedWrite(entity,guarded,Manifest.EDIT_NAMED_ROWS.getOrDefault(matched.name(),List.of()),
        Manifest.ACCESS_CHECKS.get(matched.name()),Manifest.SHARED_EDIT_NAMED.getOrDefault(matched.name(),List.of()),publicKey,parent,body,user);
    }else switch (matched.kind()) {
      case "placeGroupedDocument" -> result = placeGroupedDocument(body,user);
      case "receiveFrozenOrder" -> result = receiveFrozenOrder(entity,body,user);
      case "commitPricedDocument" -> result = commitPricedDocument(entity,body,user);
      case "create" -> {
        // S28: enqueueing a job needs the grants of its effect; the processor
        // alone writes the job's attempts and outcome.
        var job=Manifest.DEFERRED.stream().filter(d->d.entity().equals(entity.name())).findFirst().orElse(null);
        if(job!=null){
          if(job.requiredWrites().stream().anyMatch(c->user.getAuthorities().stream().noneMatch(a->a.getAuthority().equals(c))))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN);
          if(body!=null&&job.clientDenied().stream().anyMatch(body::containsKey))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Job progress is written by the processor");
        }
        try{result = create(entity, matched, createBody, user,request.getHeader("If-Match"),false);}
        catch(ResponseStatusException ex){
          // GEN-4: the parent named on the path was removed before the insert.
          if(parentScope!=null&&ex.getStatusCode().value()==400&&foreignKeyViolation(ex,"fk_"+entity.table()+"_"+parentScope.column()))
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
          throw ex;
        }
      }
      case "get" -> result = row(entity, publicKey, user.getName(),reviewer,shared==null?null:user);
      case "importRecords" -> result = importRecords(entity, matched, body, user);
      case "exportRecords" -> {
        return exportRecords(entity, matched, publicKey, user);
      }
      case "relate", "unrelate" -> {
        return ResponseEntity.ok().header("Cache-Control","no-store").body(relation(matched,publicKey,user.getName()));
      }
      case "updateAccount" -> {
        return accountUpdate(matched,accountOp,body,query,user.getName());
      }
      case "currentAccount" -> {
        if(!query.isEmpty())throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Unexpected query");
        if (Manifest.ACCOUNT == null || !entity.name().equals(Manifest.ACCOUNT.entity())) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        result = row(entity, user.getName());
      }
      case "atomicHistory" -> result = atomicHistory(matched,publicKey,query,user,request);
      case "atomicCommand" -> result = atomicCommand(matched,body,request,user);
      case "exactTablePreview" -> result = exactTablePreview(matched,body,request);
      case "completedOrderDurationPage" -> result = completedOrderDurationPage(matched,publicKey,query,user,request);
      case "groupedStockPage" -> result = groupedStockPage(matched,publicKey,query,user);
      case "sumRelated" -> result = sumRelated(matched,publicKey);
      case "sumDetails" -> result = sumDetails(matched,publicKey);
      case "reconcileExact" -> result = reconcileExact(matched,publicKey);
      case "adjustExact" -> result = adjustExact(entity,publicKey,body,user);
      case "lookupExactAdjustment" -> result = lookupExactAdjustment(entity,publicKey,adjustmentKey,user.getName());
      case "listPage" -> result = page(entity, wireQuery(matched,query), matched, user.getName(),reviewer,shared==null?null:user);
      case "queryPage" -> {
        var plan=Manifest.QUERIES.get(matched.name());
        if(plan==null||plan.requiredRead().stream().anyMatch(c->user.getAuthorities().stream()
            .noneMatch(a->a.getAuthority().equals(c))))throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        result=queryPage(entity,wireQuery(matched,query),matched,parentKey,user);
      }
      case "inboxPage", "ackNotification" -> result = inbox(entity, matched, publicKey, query, body, user, request);
      case "auditPage" -> result = auditPage(entity, publicKey, query, matched);
      case "patchFields" -> result = patch(entity, matched, publicKey, body, user.getName(),request.getHeader("If-Match"));
      case "replaceDetails" -> result = replaceDetails(entity, matched, publicKey, body,
        user,request.getHeader("If-Match"));
      case "patchTogether" -> result = patchTogether(entity, matched, publicKey, body, user.getName());
      case "ownedCollectionDelete", "ownedCollectionReplace" -> result = ownedCollection(matched,publicKey,body,user);
      case "atomicRelatedDecrement" -> result = relatedDecrement(matched,body,user);
      case "atomicBatchIncrement" -> result = batchIncrement(matched,body);
      case "atomicIncrement" -> result = increment(entity, matched, publicKey, body);
      case "transition" -> result = transition(entity, matched, publicKey, body,
        request.getHeader("If-Match"),user.getName());
      case "reassignReference" -> result = reassignReference(entity, matched, publicKey, body);
      case "delete" -> result = delete(entity, matched, publicKey, user,
        request.getHeader("If-Match"),body);
      default -> throw new IllegalStateException("Unsupported generated behavior");
    }
    if(shared!=null&&(shared.callerLevel()!=null||!shared.hidden().isEmpty())&&Set.of("create","get","listPage","queryPage","patchFields","transition").contains(matched.kind()))
      result=withCallerLevel(entity,shared,result,user);
    if(!matched.audit().isEmpty()&&!matched.kind().equals("delete")){
      if(user==null || !user.isAuthenticated())
        throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
      @SuppressWarnings("unchecked")
      var updated=(Map<String,Object>)result;
      String id=String.valueOf(updated.get(entity.identity()));
      for(String field:matched.audit()){
        Object after=updated.get(field);
        String before=matched.kind().equals("transition")?matched.fromState():
            Set.of("reassignReference","patchFields").contains(matched.kind())?
              (body.get("expected")==null?null:String.valueOf(body.get("expected"))):null;
        jdbc.update("INSERT INTO protocolia_audit_event "+
          "(actor,entity_name,resource_id,operation_name,field_name,before_value,after_value) "+
          "VALUES (:actor,:entity,:id,:op,:field,:before,:after)",
          new MapSqlParameterSource().addValue("actor",user.getName())
          .addValue("entity",entity.name()).addValue("id",id)
          .addValue("op",matched.name()).addValue("field",field)
          .addValue("before",before).addValue("after",after==null?null:String.valueOf(after)));
      }
    }
    var sensitive=entity.fields().stream().filter(f->f.readCapability()!=null&&
      (user==null||user.getAuthorities().stream().noneMatch(a->a.getAuthority().equals(f.readCapability()))))
      .map(Manifest.Field::name).toList();
    if(!sensitive.isEmpty()&&result instanceof Map<?,?> raw){
      if(matched.kind().equals("listPage")){
        var page=new LinkedHashMap<String,Object>();
        raw.forEach((key,val)->page.put(String.valueOf(key),val));
        var entries=(List<?>)page.get("items");
        page.put("items",entries.stream().map(item->{
          var record=new LinkedHashMap<String,Object>();
          ((Map<?,?>)item).forEach((key,val)->record.put(String.valueOf(key),val));
          sensitive.forEach(record::remove);
          return record;
        }).toList());
        result=page;
      }else if(Set.of("create","adjustExact","get","patchFields","patchTogether").contains(matched.kind())){
        var record=new LinkedHashMap<String,Object>();
        raw.forEach((key,val)->record.put(String.valueOf(key),val));
        sensitive.forEach(record::remove);
        result=record;
      }
    }
    var acknowledgment=matched.kind().equals("delete")?Manifest.WIRE_ACKNOWLEDGMENTS.get(matched.name()):null;
    int status = Set.of("create","adjustExact","commitPricedDocument","receiveFrozenOrder","placeGroupedDocument").contains(matched.kind()) ? (matched.kind().equals("create")?createdStatus(matched.name()):201) : acknowledgment!=null ? 200 : Set.of("delete","ownedCollectionDelete").contains(matched.kind()) ? 204 : 200;
    if(acknowledgment!=null)return ResponseEntity.status(200).body(new LinkedHashMap<>(acknowledgment));
    var response=ResponseEntity.status(status);
    if(Manifest.ATOMIC_COMMAND!=null||Set.of("lookupExactAdjustment","exactTablePreview").contains(matched.kind()))response.header("Cache-Control","no-store");
    if(result instanceof Map<?,?> v && v.get("documentVersion") instanceof Number number)
      response.header("ETag","\""+number.intValue()+"\"");
    // S24b: the document revision reached by this write, read in its transaction.
    if(Manifest.PRECONDITION_OPS.contains(matched.name())){
      Object reached=jdbc.queryForList("SELECT current_setting('protocolia.if_match',true) AS revision",Map.of()).get(0).get("revision");
      if(reached instanceof String r&&r.matches("[1-9][0-9]{0,9}"))response.header("X-ProtocolIA-Document-Version",r);
    }
    Object payload=readResponse(matched,result);
    var wirePage=Manifest.WIRE_PAGES.get(matched.name());
    if(wirePage!=null)payload=wirePageBody(wirePage,payload);
    if(matched.kind().equals("currentAccount")&&accountOp!=null&&(accountOp.issueToken()!=null||accountOp.replyFields()!=null)&&payload instanceof Map<?,?> m){
      var all=new LinkedHashMap<String,Object>();
      m.forEach((k,v)->all.put(String.valueOf(k),v));
      var copy=published(accountOp,all);
      if(Manifest.ACCOUNT.generatedIdentity())copy.remove(entity.identity());
      if(accountOp.issueToken()!=null)copy.put(accountOp.issueToken(),AccountTokens.sign(user.getName()));
      response.header("Cache-Control","no-store");
      payload=copy;
    }
    return response.body(wrapEnvelope(accountOp,payload));
  }

  // GEN-3: declared page/size transport over the canonical limit/offset page.
  // Only the successful wire changes; bounds failures answer like the canonical form.
  private static Map<String,String> wireQuery(Manifest.Op op,Map<String,String> query){
    var p=Manifest.WIRE_PAGES.get(op.name());
    if(p==null)return query;
    var out=new LinkedHashMap<String,String>();
    for(var e:query.entrySet()){
      String k=e.getKey();
      if(k.equals(p.index())||k.equals(p.size()))continue;
      if(k.equals("limit")||k.equals("offset"))throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid page bounds");
      out.put(k,e.getValue());
    }
    int index=wireInteger(query.get(p.index()),p.base(),p.base(),p.indexMax());
    int size=wireInteger(query.get(p.size()),p.sizeDefault(),p.sizeMin(),p.sizeMax());
    out.put("limit",String.valueOf(size));
    out.put("offset",String.valueOf((index-p.base())*size));
    return out;
  }
  private static int wireInteger(String raw,int fallback,int min,int max){
    if(raw==null)return fallback;
    if(!raw.matches("-?[0-9]{1,10}"))throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid page bounds");
    long n=Long.parseLong(raw);
    if(n<min||n>max)throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid page bounds");
    return (int)n;
  }
  private static Map<String,Object> wirePageBody(Manifest.WirePage p,Object canonical){
    if(!(canonical instanceof Map<?,?> page)||!(page.get("items") instanceof List<?> items)||
       !(page.get("total") instanceof Number total)||!(page.get("limit") instanceof Number limit)||!(page.get("offset") instanceof Number offset))
      throw new IllegalStateException("Invalid canonical page");
    int t=total.intValue(),size=limit.intValue(),from=offset.intValue();
    var body=new LinkedHashMap<String,Object>();
    body.put(p.items(),items);
    if(p.number()!=null)body.put(p.number(),from/size+p.base());
    if(p.sizeField()!=null)body.put(p.sizeField(),size);
    if(p.total()!=null)body.put(p.total(),t);
    if(p.pages()!=null)body.put(p.pages(),(t+size-1)/size);
    if(p.first()!=null)body.put(p.first(),from==0);
    if(p.last()!=null)body.put(p.last(),from+size>=t);
    return body;
  }

  @SuppressWarnings("unchecked")
  private static Map<String,Object> unwrapEnvelope(Manifest.AccountOp op, Map<String,Object> raw){
    if(op==null||op.requestEnvelope()==null)return raw;
    if(raw==null||raw.size()!=1||!(raw.get(op.requestEnvelope()) instanceof Map<?,?> inner))
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Expected {\""+op.requestEnvelope()+"\":{...}}");
    var copy=new LinkedHashMap<String,Object>();
    inner.forEach((k,v)->copy.put(String.valueOf(k),v));
    return copy;
  }
  private static Object wrapEnvelope(Manifest.AccountOp op, Object payload){
    return op==null||op.responseEnvelope()==null?payload:Map.of(op.responseEnvelope(),payload);
  }
  /** GEN-1: publish only the declared profile fields when the contract names a subset. */
  private static Map<String,Object> published(Manifest.AccountOp op, Map<String,Object> record){
    var copy=new LinkedHashMap<String,Object>();
    if(op==null||op.replyFields()==null){copy.putAll(record);return copy;}
    for(String k:op.replyFields())copy.put(k,record.get(k));
    return copy;
  }
  private Map<String,Object> withToken(Manifest.AccountOp op, Map<String,Object> record, String subject){
    var copy=new LinkedHashMap<String,Object>(record);
    if(Manifest.ACCOUNT!=null&&Manifest.ACCOUNT.generatedIdentity()){
      var entity=Manifest.ENTITIES.stream().filter(e->e.name().equals(Manifest.ACCOUNT.entity())).findFirst().orElseThrow();
      copy.remove(entity.identity());
    }
    if(op!=null&&op.issueToken()!=null)copy.put(op.issueToken(),AccountTokens.sign(subject));
    return copy;
  }
  // F3: owner implementations of declared pure calculations, loaded once at
  // startup from the image's extensions folder and checked against the
  // declared name and version; a missing or different one stops the app.
  private final java.util.Map<String,java.lang.reflect.Method> extensions=new java.util.HashMap<>();
  @jakarta.annotation.PostConstruct
  void loadExtensions(){
    if(Manifest.COMPUTE.isEmpty())return;
    var dir=java.nio.file.Path.of(System.getenv().getOrDefault("PROTOCOLIA_EXTENSIONS_DIR","/app/extensions"));
    if(!java.nio.file.Files.isDirectory(dir))dir=java.nio.file.Path.of("target","protocolia-extensions");
    try{
      var loader=new java.net.URLClassLoader(new java.net.URL[]{dir.toUri().toURL()},DomainRuntime.class.getClassLoader());
      for(var x:Manifest.COMPUTE.values()){
        Class<?> type;
        try{type=Class.forName(x.className(),true,loader);}
        catch(ClassNotFoundException missing){throw new IllegalStateException("PROTOCOLIA_EXTENSION_MISSING "+x.name()+" "+x.version());}
        var method=type.getMethod("compute",Map.class);
        if(!java.lang.reflect.Modifier.isStatic(method.getModifiers())||!x.name().equals(type.getField("NAME").get(null))||!x.version().equals(type.getField("VERSION").get(null)))
          throw new IllegalStateException("PROTOCOLIA_EXTENSION_INCOMPATIBLE "+x.name()+" "+x.version());
        extensions.put(x.name(),method);
      }
    }catch(IllegalStateException e){throw e;}
    catch(ReflectiveOperationException|java.net.MalformedURLException e){throw new IllegalStateException("PROTOCOLIA_EXTENSION_INCOMPATIBLE",e);}
  }
  private static String computeIssue(List<Manifest.ComputeField> fields,Object value,Map<String,Object> out){
    if(!(value instanceof Map<?,?> map))return "body";
    var known=new java.util.HashSet<String>();for(var f:fields)known.add(f.name());
    for(var k:map.keySet())if(!(k instanceof String key)||!known.contains(key))return String.valueOf(k);
    for(var f:fields){
      Object v=map.get(f.name());
      if(v==null){if(f.required()||map.containsKey(f.name()))return f.name();continue;}
      switch(f.type()){
        case "boolean"->{if(!(v instanceof Boolean))return f.name();}
        case "int32"->{
          if(!(v instanceof Integer||v instanceof Long||v instanceof Short||v instanceof Byte))return f.name();
          long n=((Number)v).longValue();
          if(n<(f.min()==null?Integer.MIN_VALUE:f.min())||n>(f.max()==null?Integer.MAX_VALUE:f.max()))return f.name();
          v=(int)n;
        }
        default->{
          if(!(v instanceof String text)||text.indexOf(0)>=0)return f.name();
          int n=text.codePointCount(0,text.length());
          if((f.minLength()!=null&&n<f.minLength())||(f.maxLength()!=null&&n>f.maxLength())||(f.choices()!=null&&!f.choices().contains(text))||
             (f.pattern()!=null&&!java.util.regex.Pattern.compile(f.pattern()).matcher(text).matches()))return f.name();
        }
      }
      out.put(f.name(),v);
    }
    return null;
  }
  private ResponseEntity<Object> compute(Manifest.Op op,Object body,Map<String,String> query,Authentication user){
    var x=Manifest.COMPUTE.get(op.name());var method=x==null?null:extensions.get(x.name());
    if(method==null)throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    if(user==null||user.getAuthorities().stream().noneMatch(a->a.getAuthority().equals(op.capability())))throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    if(!query.isEmpty())throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Unexpected query");
    var input=new java.util.LinkedHashMap<String,Object>();
    String issue=computeIssue(x.input(),body,input);
    if(issue!=null)throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid "+issue);
    Object answer;
    try{answer=method.invoke(null,java.util.Collections.unmodifiableMap(input));}
    catch(java.lang.reflect.InvocationTargetException e){
      if(e.getCause() instanceof IllegalArgumentException refusal){
        String message=refusal.getMessage();
        throw new ResponseStatusException(HttpStatus.valueOf(422),message!=null&&!message.isEmpty()&&message.length()<=200&&message.indexOf(0)<0?message:"Refused by "+x.name());
      }
      System.err.println("PROTOCOLIA_EXTENSION_FAILED "+x.name()+" "+x.version());
      throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR,"Extension failed");
    }catch(IllegalAccessException e){throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR,"Extension failed");}
    var output=new java.util.LinkedHashMap<String,Object>();
    String bad=computeIssue(x.output(),answer,output);
    if(bad!=null){System.err.println("PROTOCOLIA_EXTENSION_OUTPUT_REFUSED "+x.name()+" "+x.version()+" "+bad);throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR,"Extension failed");}
    return ResponseEntity.ok().header("Cache-Control","no-store").header("Vary","Authorization").body(output);
  }
  /** S28: process queued jobs; each step is one PostgreSQL transaction (SKIP LOCKED). */
  @jakarta.annotation.PostConstruct
  void startJobWorker(){
    if(Manifest.DEFERRED.isEmpty()||"off".equals(System.getenv("PROTOCOLIA_JOB_WORKER")))return;
    long delay=Long.parseLong(System.getenv().getOrDefault("PROTOCOLIA_JOB_INTERVAL_MS","1000"));
    if(delay<100||delay>3600000)throw new IllegalStateException("Invalid PROTOCOLIA_JOB_INTERVAL_MS (100..3600000)");
    var executor=java.util.concurrent.Executors.newSingleThreadScheduledExecutor(r->{var t=new Thread(r,"protocolia-jobs");t.setDaemon(true);return t;});
    executor.scheduleWithFixedDelay(()->{
      for(var job:Manifest.DEFERRED){
        if(!job.functionName().matches("pia_jobs_step_[0-9]+"))continue;
        try{
          String sql="SELECT public."+job.functionName()+"()";
          if(job.serializable()){
            var source=java.util.Objects.requireNonNull(jdbc.getJdbcTemplate().getDataSource());
            var tx=new org.springframework.transaction.support.TransactionTemplate(new org.springframework.jdbc.datasource.DataSourceTransactionManager(source));
            tx.setPropagationBehavior(org.springframework.transaction.TransactionDefinition.PROPAGATION_REQUIRES_NEW);
            tx.setIsolationLevel(org.springframework.transaction.TransactionDefinition.ISOLATION_SERIALIZABLE);
            tx.execute(status->jdbc.getJdbcTemplate().queryForObject(sql,Integer.class));
          }else jdbc.getJdbcTemplate().queryForObject(sql,Integer.class);
        }
        catch(RuntimeException error){System.err.println("PROTOCOLIA_JOB_STEP_FAILED");}
      }
    },delay,delay,java.util.concurrent.TimeUnit.MILLISECONDS);
  }
  /** S27: one delimited line as a record, or null when it is malformed. */
  private Map<String,Object> parseRecord(Manifest.Entity e, Manifest.TextImport t, String line){
    String[] values=line.split(",",-1);
    int tailStart=t.fields().size();
    while(tailStart>0){
      String name=t.fields().get(tailStart-1).name();
      var field=e.fields().stream().filter(f->f.name().equals(name)).findFirst().orElse(null);
      if(field==null||field.required())break;
      tailStart--;
    }
    boolean omitted=values.length==tailStart&&tailStart<t.fields().size();
    if(!omitted&&values.length!=t.fields().size())return null;
    var record=new LinkedHashMap<String,Object>();
    for(int i=0;i<values.length;i++){
      var spec=t.fields().get(i);
      var field=e.fields().stream().filter(f->f.name().equals(spec.name())).findFirst().orElse(null);
      String raw=values[i];
      if(field==null)return null;
      if("hhmm".equals(spec.codec())||"hhmmInclusiveEnd".equals(spec.codec())){
        // Numeric HHMM source records may omit leading zeroes; output stays four digits.
        if(!raw.matches("[0-9]{1,4}"))return null;
        int digits=Integer.parseInt(raw),h=digits/100,m=digits%100;
        if(h>23||m>59)return null;
        record.put(spec.name(),h*60+m+("hhmmInclusiveEnd".equals(spec.codec())?1:0));
      }else if(field.type().equals("int32")){
        if(!raw.matches("-?[0-9]{1,10}"))return null;
        long n=Long.parseLong(raw);
        if(n<Integer.MIN_VALUE||n>Integer.MAX_VALUE)return null;
        record.put(spec.name(),(int)n);
      }else record.put(spec.name(),raw);
    }
    // The optional tail is absent exactly when the declared field has the value.
    if(t.tailField()!=null&&t.tailEquals().equals(record.get(t.tailField()))!=omitted)return null;
    if(!t.identityFrom().isEmpty())
      record.put(e.identity(),String.join("-",t.identityFrom().stream().map(n->String.valueOf(record.get(n))).toList()));
    return record;
  }
  /** S27: each line an ordinary create (in its own savepoint); refused lines are skipped and counted. */
  private Object importRecords(Manifest.Entity e, Manifest.Op op, Map<String,Object> body, Authentication user){
    var t=Manifest.TEXT_IMPORTS.get(op.name());
    var create=t==null?null:Manifest.OPS.stream().filter(x->x.name().equals(t.createOp())).findFirst().orElse(null);
    if(t==null||create==null)throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    if(body==null||body.size()!=1||!(body.get(t.request()) instanceof String text)||text.length()>1000000)
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    var lines=java.util.Arrays.stream(text.split("\\r?\\n")).filter(l->!l.isBlank()).toList();
    if(lines.size()>5000)throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    var created=new java.util.ArrayList<Object>();
    int skipped=0;
    var status=org.springframework.transaction.interceptor.TransactionAspectSupport.currentTransactionStatus();
    for(String line:lines){
      var record=parseRecord(e,t,line);
      if(record==null){skipped++;continue;}
      Object savepoint=status.createSavepoint();
      try{
        created.add(create(e,create,record,user,null,false));
        status.releaseSavepoint(savepoint);
      }catch(ResponseStatusException ex){
        status.rollbackToSavepoint(savepoint);
        int code=ex.getStatusCode().value();
        if(code!=400&&code!=409)throw ex;
        skipped++;
      }catch(DataIntegrityViolationException ex){
        status.rollbackToSavepoint(savepoint);
        skipped++;
      }
    }
    var result=new LinkedHashMap<String,Object>();
    result.put(t.list(),created);
    result.put(t.skipped(),skipped);
    return result;
  }
  /** S27: delimited text export of one row's child sections, in identity order. */
  private ResponseEntity<Object> exportRecords(Manifest.Entity e, Manifest.Op op, String key, Authentication user){
    var sections=Manifest.TEXT_EXPORTS.get(op.name());
    if(sections==null||user==null)throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    for(var section:sections)if(section.requiredReads().stream().anyMatch(c->user.getAuthorities().stream().noneMatch(a->a.getAuthority().equals(c))))
      throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    var args=new MapSqlParameterSource("key",key);
    if(jdbc.queryForList("SELECT 1 FROM "+e.table()+" WHERE "+e.identityColumn()+"=:key",args).isEmpty())
      throw new ResponseStatusException(HttpStatus.NOT_FOUND);
    var out=new StringBuilder();
    for(var section:sections){
      var joins=new LinkedHashMap<String,String>();
      for(var c:section.columns())if(c.joinTable()!=null)
        joins.putIfAbsent(c.joinAlias()," JOIN "+c.joinTable()+" "+c.joinAlias()+" ON "+c.joinAlias()+"."+c.joinKey()+"=t."+c.joinOn());
      var select=new java.util.ArrayList<String>();
      for(int i=0;i<section.columns().size();i++)select.add(section.columns().get(i).column()+" AS c"+i);
      var rows=jdbc.queryForList("SELECT "+String.join(",",select)+" FROM "+section.table()+" t"+String.join("",joins.values())+
        " WHERE t."+section.referenceColumn()+"=:key ORDER BY t."+section.identityColumn()+" COLLATE \"C\"",args);
      for(var row:rows){
        var values=new java.util.ArrayList<String>();
        for(int i=0;i<section.columns().size();i++){
          Object v=row.get("c"+i);
          if(v==null){values.add(null);continue;}
          if("hhmm".equals(section.columns().get(i).codec())||"hhmmInclusiveEnd".equals(section.columns().get(i).codec())){int n=((Number)v).intValue()-("hhmmInclusiveEnd".equals(section.columns().get(i).codec())?1:0);values.add(String.format(java.util.Locale.ROOT,"%02d%02d",n/60,n%60));}
          else values.add(String.valueOf(v));
        }
        // Absent trailing values are left out; an absent value inside the line stays empty.
        while(!values.isEmpty()&&values.get(values.size()-1)==null)values.remove(values.size()-1);
        out.append(String.join(",",values.stream().map(v->v==null?"":v).toList())).append("\n");
      }
    }
    return ResponseEntity.ok().header("Cache-Control","no-store").header("Content-Type","text/plain; charset=utf-8").body(out.toString());
  }
  /** S25: idempotently relate or unrelate the signed-in subject to the row named by the key. */
  private Object relation(Manifest.Op op, String key, String subject){
    var r=Manifest.RELATIONS.get(op.name());
    var respond=r==null?null:Manifest.OPS.stream().filter(x->x.name().equals(r.respondWith())&&x.kind().equals("get")).findFirst().orElse(null);
    var target=respond==null?null:Manifest.ENTITIES.stream().filter(e->e.name().equals(respond.entity())).findFirst().orElse(null);
    if(r==null||respond==null||target==null||subject==null)throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    if(key==null||key.isEmpty()||key.codePointCount(0,key.length())>255||key.indexOf(0)>=0)throw new ResponseStatusException(HttpStatus.NOT_FOUND);
    var args=new MapSqlParameterSource("owner",subject).addValue("key",key);
    if(op.kind().equals("relate")){
      // One junction row per (subject, row): its identity derives from the pair.
      String id;
      try{
        byte[] digest=java.security.MessageDigest.getInstance("SHA-256").digest((subject+"\u0000"+key).getBytes(StandardCharsets.UTF_8));
        id=java.util.HexFormat.of().formatHex(digest).substring(0,40);
      }catch(java.security.NoSuchAlgorithmException e){throw new IllegalStateException(e);}
      try{
        jdbc.update("INSERT INTO "+r.table()+" ("+r.identityColumn()+","+r.ownerColumn()+","+r.fieldColumn()+") VALUES (:id,:owner,:key) ON CONFLICT DO NOTHING",args.addValue("id",id));
      }catch(DataIntegrityViolationException ex){
        if(constraintSqlState(ex,"23503"))throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        throw ex;
      }
    }else jdbc.update("DELETE FROM "+r.table()+" WHERE "+r.ownerColumn()+"=:owner AND "+r.fieldColumn()+"=:key",args);
    Object payload=readResponse(respond,row(target,key,subject));
    var envelope=Manifest.ACCOUNT_OPS.get(respond.name());
    return wrapEnvelope(envelope,payload);
  }
  /** S26: sign in with the login field and the password. */
  private ResponseEntity<Object> accountLogin(Manifest.Op op, Manifest.AccountOp accountOp, Map<String,Object> body, Map<String,String> query,HttpServletRequest request){
    var a=Manifest.ACCOUNT;
    if(a==null||accountOp==null||accountOp.password()==null||!op.entity().equals(a.entity())||!op.capability().equals("public"))
      throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    String loginInput=accountOp.loginInput()==null?a.login():accountOp.loginInput();
    if(!query.isEmpty()||body==null||!new java.util.TreeSet<>(body.keySet()).equals(new java.util.TreeSet<>(List.of(loginInput,accountOp.password()))))
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    var loginEntity=Manifest.ENTITIES.stream().filter(e->e.name().equals(a.entity())).findFirst().orElseThrow();
    var loginField=loginEntity.fields().stream().filter(f->f.name().equals(a.login())).findFirst().orElseThrow();
    boolean typed=hasWireMessages(op,422);
    if(typed){
      Object raw=body.get(loginInput),secret=body.get(accountOp.password());
      if(!(raw instanceof String text)||text.isBlank()||(accountOp.loginInput()==null?(loginField.minLength()!=null&&text.length()<loginField.minLength()||loginField.maxLength()!=null&&text.length()>loginField.maxLength()||loginField.pattern()!=null&&!Pattern.matches(loginField.pattern(),text)):text.codePointCount(0,text.length())>255))throw new InvalidInputField(loginInput,"invalid_format",raw==null||raw instanceof String blankText&&blankText.isBlank()?"blank":"invalid_format");
      if(!(secret instanceof String secretText)||secretText.isEmpty()||secretText.codePointCount(0,secretText.length())>256)throw new InvalidInputField(accountOp.password(),"invalid_format",secret==null||"".equals(secret)?"blank":"invalid_format");
    }
    if(!(body.get(loginInput) instanceof String login)||login.isEmpty()||(accountOp.loginInput()==null?login.length():login.codePointCount(0,login.length()))>255||
       !(body.get(accountOp.password()) instanceof String password)||password.length()>256)
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    if(Manifest.MANAGED_IDENTITY){
      int len=login.codePointCount(0,login.length()),plen=password.codePointCount(0,password.length());
      if(loginField.minLength()!=null&&len<loginField.minLength()||loginField.maxLength()!=null&&len>loginField.maxLength()||loginField.pattern()!=null&&!Pattern.matches(loginField.pattern(),login)||plen<Manifest.MANAGED_PASSWORD_MIN||plen>Manifest.MANAGED_PASSWORD_MAX||password.indexOf(0)>=0)
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
      String peer=request.getRemoteAddr();
      if(peer==null||peer.length()>80)throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
      String canonical=jdbc.getJdbcTemplate().queryForObject("SELECT host(CASE WHEN ip <<= '::ffff:0:0/96'::inet THEN '0.0.0.0'::inet + (ip - '::ffff:0:0'::inet) ELSE ip END) FROM (SELECT CAST(? AS inet) AS ip) p",String.class,peer);
      String origin=AccountTokens.originDigest(canonical);
      var known=jdbc.queryForList("SELECT a."+a.identityColumn()+"::text AS id,c.password_hash AS hash,c.auth_epoch AS epoch FROM "+a.table()+" a JOIN protocolia_account_credential c ON c.account_id=a."+a.identityColumn()+" WHERE a."+a.loginColumn()+"=:login",new MapSqlParameterSource("login",login));
      var row=known.isEmpty()?null:known.get(0);
      boolean match=AccountTokens.verify(password,row==null?null:(String)row.get("hash"));
      String token=match?AccountTokens.opaqueToken():null;
      String json;
      try{json=jdbc.queryForObject("SELECT public.pia_managed_login(:id,:origin,:match,CAST(:epoch AS bigint),:digest)::text",
        new MapSqlParameterSource("id",row==null?null:row.get("id")).addValue("origin",origin).addValue("match",match).addValue("epoch",row==null?null:row.get("epoch")).addValue("digest",token==null?null:AccountTokens.digest(token)),String.class);}
      catch(DataAccessException error){if(constraintSqlState(error,"P0409"))throw new ResponseStatusException(HttpStatus.UNAUTHORIZED,"Invalid credentials");throw error;}
      var decision=new tools.jackson.databind.ObjectMapper().readValue(json,Map.class);
      // Return rather than throw: dispatch's transaction must commit denials.
      if(!Boolean.TRUE.equals(decision.get("admitted"))||token==null)
        return ResponseEntity.status(401).header("Cache-Control","no-store").body(Map.of("message","Invalid credentials"));
      return ResponseEntity.ok().header("Cache-Control","no-store").body(Map.of(accountOp.issueToken(),token));
    }
    var columns=accountOp.loginColumns();
    String predicate=columns.isEmpty()?"a."+a.loginColumn()+"=:login":columns.stream().map(c->"a.\""+c+"\"=:login").collect(java.util.stream.Collectors.joining(" OR ","(",")"));
    var rows=jdbc.queryForList("SELECT a."+a.identityColumn()+"::text AS id,c.password_hash AS hash FROM "+a.table()+
      " a LEFT JOIN protocolia_account_credential c ON c.account_id=a."+a.identityColumn()+" WHERE "+predicate+(columns.isEmpty()?"":" LIMIT 2"),
      new MapSqlParameterSource("login",login));
    String hash=rows.size()==1?(String)rows.get(0).get("hash"):null;
    if(!AccountTokens.verify(password,hash)||rows.size()!=1)throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
    String id=(String)rows.get(0).get("id");
    if(accountOp.tokenOnly()){
      var payload=new LinkedHashMap<String,Object>();payload.put(accountOp.issueToken(),AccountTokens.sign(id));
      if(accountOp.schemeField()!=null)payload.put(accountOp.schemeField(),a.scheme());
      return ResponseEntity.ok().header("Cache-Control","no-store").body(wrapEnvelope(accountOp,payload));
    }
    var entity=Manifest.ENTITIES.stream().filter(e->e.name().equals(a.entity())).findFirst().orElseThrow();
    return ResponseEntity.ok().header("Cache-Control","no-store").body(wrapEnvelope(accountOp,withToken(accountOp,row(entity,id),id)));
  }
  // Body commands of the contextual surface share one closed dispatch: the SQL function owns authority, validation and audit.
  private record ContextCommand(java.util.Map<String,String> functions,String pattern,int success,Set<Integer> denied) {}
  private static final java.util.Map<String,ContextCommand> CONTEXT_COMMANDS=java.util.Map.ofEntries(
    java.util.Map.entry("managedContextCreate",new ContextCommand(Manifest.MANAGED_CONTEXT_CREATES,"pia_context_create_[a-z][a-z0-9_]*",201,Set.of(400,401,403,409))),
    java.util.Map.entry("managedContextList",new ContextCommand(Manifest.MANAGED_CONTEXT_LISTS,"pia_context_list_[a-z][a-z0-9_]*",200,Set.of(400,401,403))),
    java.util.Map.entry("managedTransactionLog",new ContextCommand(Manifest.MANAGED_TRANSACTION_LOGS,"pia_transaction_log_view",200,Set.of(400,401,403))),
    java.util.Map.entry("managedContextEdit",new ContextCommand(Manifest.MANAGED_CONTEXT_EDITS,"pia_context_edit_[a-z][a-z0-9_]*",200,Set.of(400,401,403,404,409))),
    java.util.Map.entry("managedContextReassign",new ContextCommand(Manifest.MANAGED_CONTEXT_REASSIGNS,"pia_context_reassign_[a-z][a-z0-9_]*",204,Set.of(400,401,403,404,409))),
    java.util.Map.entry("managedContextProfile",new ContextCommand(Manifest.MANAGED_CONTEXT_PROFILES,"pia_context_profile_[a-z][a-z0-9_]*",200,Set.of(400,401,403,404))),
    java.util.Map.entry("managedContextUpsert",new ContextCommand(Manifest.MANAGED_CONTEXT_UPSERTS,"pia_context_upsert_[a-z][a-z0-9_]*",200,Set.of(400,401,403,404,409))),
    java.util.Map.entry("managedCatalogCreate",new ContextCommand(Manifest.MANAGED_CATALOGS,"pia_catalog_create_[a-z][a-z0-9_]*",201,Set.of(400,401,403,409))),
    java.util.Map.entry("managedCatalogView",new ContextCommand(Manifest.MANAGED_CATALOGS,"pia_catalog_view_[a-z][a-z0-9_]*",200,Set.of(400,401,403,404))),
    java.util.Map.entry("managedCatalogList",new ContextCommand(Manifest.MANAGED_CATALOGS,"pia_catalog_list_[a-z][a-z0-9_]*",200,Set.of(400,401,403))),
    java.util.Map.entry("managedCatalogEdit",new ContextCommand(Manifest.MANAGED_CATALOGS,"pia_catalog_edit_[a-z][a-z0-9_]*",200,Set.of(400,401,403,404,409))),
    java.util.Map.entry("managedCatalogDelete",new ContextCommand(Manifest.MANAGED_CATALOGS,"pia_catalog_delete_[a-z][a-z0-9_]*",204,Set.of(400,401,403,404,409))),
    java.util.Map.entry("managedRecordCreate",new ContextCommand(Manifest.MANAGED_RECORDS,"pia_record_create_[a-z][a-z0-9_]*",201,Set.of(400,401,403,409))),
    java.util.Map.entry("managedRecordView",new ContextCommand(Manifest.MANAGED_RECORDS,"pia_record_view_[a-z][a-z0-9_]*",200,Set.of(400,401,403,404))),
    java.util.Map.entry("managedRecordList",new ContextCommand(Manifest.MANAGED_RECORDS,"pia_record_list_[a-z][a-z0-9_]*",200,Set.of(400,401,403))),
    java.util.Map.entry("managedRecordEdit",new ContextCommand(Manifest.MANAGED_RECORDS,"pia_record_edit_[a-z][a-z0-9_]*",200,Set.of(400,401,403,404,409))),
    java.util.Map.entry("managedRecordDelete",new ContextCommand(Manifest.MANAGED_RECORDS,"pia_record_delete_[a-z][a-z0-9_]*",204,Set.of(400,401,403,404,409))));
  private ResponseEntity<Object> managedContextCommand(Manifest.Op op,Map<String,Object> body,Map<String,String> query,HttpServletRequest request,Authentication user){
    ContextCommand command=CONTEXT_COMMANDS.get(op.kind());
    String fn=command==null?null:command.functions().get(op.name()),header=request.getHeader("Authorization");
    if(!Manifest.MANAGED_IDENTITY||fn==null||!fn.matches(command.pattern()))throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    if(user==null||!user.getName().equals(request.getAttribute("protocolia.verifiedLocalAccount"))||header==null||!header.matches("Bearer [A-Za-z0-9_-]{43}"))throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
    if(body==null||!query.isEmpty())throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    var mapper=new tools.jackson.databind.ObjectMapper();
    String json=jdbc.getJdbcTemplate().queryForObject("SELECT public."+fn+"(?,?::jsonb)::text",String.class,AccountTokens.digest(header.substring(7)),mapper.writeValueAsString(body));
    Map decision=mapper.readValue(json,Map.class);
    if(Integer.valueOf(command.success()).equals(decision.get("status")))return command.success()==204?ResponseEntity.noContent().header("Cache-Control","no-store").build():ResponseEntity.status(command.success()).header("Cache-Control","no-store").body(decision.get("record"));
    if(decision.get("status") instanceof Integer status&&command.denied().contains(status))return ResponseEntity.status(status).header("Cache-Control","no-store").body(Map.of("message","Contextual operation denied"));
    throw new IllegalStateException("Invalid contextual command decision");
  }
  private ResponseEntity<Object> managedContextRead(Manifest.Op op,Map<String,Object> body,Map<String,String> query,HttpServletRequest request,Authentication user){
    boolean transition=op.kind().equals("managedContextTransition");
    String fn=(transition?Manifest.MANAGED_CONTEXT_TRANSITIONS:Manifest.MANAGED_CONTEXT_READS).get(op.name()),header=request.getHeader("Authorization");
    if(!Manifest.MANAGED_IDENTITY||fn==null||!fn.matches(transition?"pia_context_transition_[a-z][a-z0-9_]*":"pia_context_read_[a-z][a-z0-9_]*"))throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    if(user==null||!user.getName().equals(request.getAttribute("protocolia.verifiedLocalAccount"))||header==null||!header.matches("Bearer [A-Za-z0-9_-]{43}"))throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
    if(body==null||!query.isEmpty()||!body.keySet().equals(Set.of("target"))||!managedUuid(body.get("target")))throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    String json=jdbc.getJdbcTemplate().queryForObject("SELECT public."+fn+"(?,?)::text",String.class,AccountTokens.digest(header.substring(7)),body.get("target"));
    Map decision=new tools.jackson.databind.ObjectMapper().readValue(json,Map.class);
    if(!transition&&Integer.valueOf(200).equals(decision.get("status")))return ResponseEntity.ok().header("Cache-Control","no-store").body(decision.get("record"));
    if(transition&&Integer.valueOf(204).equals(decision.get("status")))return ResponseEntity.noContent().header("Cache-Control","no-store").build();
    if(decision.get("status") instanceof Integer status&&(transition?Set.of(400,401,403,404,409):Set.of(400,401,403,404)).contains(status))return ResponseEntity.status(status).header("Cache-Control","no-store").body(Map.of("message","Contextual operation denied"));
    throw new IllegalStateException("Invalid contextual decision");
  }
  private ResponseEntity<Object> managedAdministration(Manifest.Op op,Map<String,Object> body,Map<String,String> query,HttpServletRequest request,Authentication user){
    var a=Manifest.ACCOUNT;
    if(!Manifest.MANAGED_IDENTITY||a==null||!a.entity().equals(op.entity()))throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    String header=request.getHeader("Authorization");
    if(user==null||!user.getName().equals(request.getAttribute("protocolia.verifiedLocalAccount"))||header==null||!header.matches("Bearer [A-Za-z0-9_-]{43}"))throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
    if(user.getAuthorities().stream().noneMatch(g->g.getAuthority().equals(op.capability())))throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    if(body==null||!query.isEmpty())throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    String digest=AccountTokens.digest(header.substring(7)),kind=op.kind(),sql;
    boolean list=kind.equals("managedAdminList"),view=kind.equals("managedAdminView"),update=kind.equals("managedAdminUpdate");
    Set<String> keys=list?(body.containsKey("after")?Set.of("after","limit"):Set.of("limit")):update?Set.of("target",Manifest.MANAGED_ROLE_FIELD,Manifest.MANAGED_ENABLED_FIELD):Set.of("target");
    if(!body.keySet().equals(keys))throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    Object[] args;
    if(list){
      if(!(body.get("limit") instanceof Integer limit)||limit<1||limit>100||body.containsKey("after")&&!managedUuid(body.get("after")))throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
      sql="SELECT public.pia_managed_admin_list(?,?,?)::text";args=new Object[]{digest,body.get("after"),limit};
    }else{
      if(!managedUuid(body.get("target")))throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
      if(update){
        if(!(body.get(Manifest.MANAGED_ROLE_FIELD) instanceof String role)||!(body.get(Manifest.MANAGED_ENABLED_FIELD) instanceof Integer enabled)||enabled<0||enabled>1)throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        sql="SELECT public.pia_managed_admin_update(?,?,?,?)::text";args=new Object[]{digest,body.get("target"),role,enabled};
      }else{
        sql=view?"SELECT public.pia_managed_admin_view(?,?)::text":"SELECT public.pia_managed_admin_delete(?,?)::text";args=new Object[]{digest,body.get("target")};
      }
    }
    Map decision;
    try{
      String json=jdbc.getJdbcTemplate().queryForObject(sql,String.class,args);
      decision=new tools.jackson.databind.ObjectMapper().readValue(json,Map.class);
    }catch(DataAccessException error){
      if(constraintSqlState(error,"P0400"))throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
      if(!list&&!view&&(constraintSqlState(error,"P0409")||constraintSqlState(error,"23503")||constraintSqlState(error,"23505")))throw new ResponseStatusException(HttpStatus.CONFLICT);
      throw error;
    }
    if(!Boolean.TRUE.equals(decision.get("admitted")))return ResponseEntity.status(403).header("Cache-Control","no-store").body(Map.of("message","Insufficient account authority"));
    if(!list&&!Boolean.TRUE.equals(decision.get("found")))return ResponseEntity.status(404).header("Cache-Control","no-store").body(Map.of("message","Identity not found"));
    if(list){
      Map<String,Object> result=new LinkedHashMap<>();result.put("records",decision.get("records"));if(decision.get("next")!=null)result.put("next",decision.get("next"));
      return ResponseEntity.ok().header("Cache-Control","no-store").body(result);
    }
    if(view)return ResponseEntity.ok().header("Cache-Control","no-store").body(decision.get("record"));
    return ResponseEntity.status(204).header("Cache-Control","no-store").build();
  }
  private static boolean managedUuid(Object value){return value instanceof String key&&key.matches("^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$");}
  // UC11-style password reset without a session. The request stores a fresh
  // temporary password (hashed, and in clear only for the outbox transport);
  // the completion takes it in place of the current password. The SQL
  // functions re-check everything under lock and record the outcome.
  private ResponseEntity<Object> managedPasswordReset(Manifest.Op op,Map<String,Object> body,Map<String,String> query){
    var a=Manifest.ACCOUNT;
    if(!Manifest.MANAGED_IDENTITY||a==null||!a.entity().equals(op.entity())||!op.capability().equals("public")||Manifest.MANAGED_RESET_SECRET_LENGTH<=0)throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    boolean request=op.kind().equals("managedPasswordResetRequest");
    String loginField=Manifest.MANAGED_RESET_LOGIN;
    Set<String> keys=request?Set.of(loginField):Set.of(loginField,"confirmPassword","currentPassword","newPassword");
    java.util.function.Predicate<Object> validLogin=v->v instanceof String s&&s.codePointCount(0,s.length())>=Manifest.MANAGED_RESET_LOGIN_MIN&&s.codePointCount(0,s.length())<=Manifest.MANAGED_RESET_LOGIN_MAX&&s.indexOf(0)<0&&
      (Manifest.MANAGED_RESET_LOGIN_PATTERN==null||java.util.regex.Pattern.compile(Manifest.MANAGED_RESET_LOGIN_PATTERN).matcher(s).find());
    java.util.function.Predicate<Object> validPassword=v->v instanceof String s&&s.codePointCount(0,s.length())>=Manifest.MANAGED_PASSWORD_MIN&&s.codePointCount(0,s.length())<=Manifest.MANAGED_PASSWORD_MAX&&s.indexOf(0)<0;
    if(!query.isEmpty()||body==null||!body.keySet().equals(keys)||!validLogin.test(body.get(loginField))||
       !request&&Set.of("confirmPassword","currentPassword","newPassword").stream().anyMatch(k->!validPassword.test(body.get(k))))
      return reply(400,"Invalid password reset");
    String login=(String)body.get(loginField);
    String json;
    try{
      if(request){
        String alphabet="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
        var random=new java.security.SecureRandom();var secret=new StringBuilder();
        while(secret.length()<Manifest.MANAGED_RESET_SECRET_LENGTH){int b=random.nextInt(256);if(b<248)secret.append(alphabet.charAt(b%62));}
        json=jdbc.queryForObject("SELECT public.pia_managed_password_reset_request(:login,:secret,:hash)::text",
          new MapSqlParameterSource("login",login).addValue("secret",secret.toString()).addValue("hash",AccountTokens.hash(secret.toString())),String.class);
      }else{
        String current=(String)body.get("currentPassword"),next=(String)body.get("newPassword");
        if(!next.equals(body.get("confirmPassword")))return reply(400,"Confirm new password by repeating it in the input field");
        if(next.equals(current))return reply(400,"New password must be different");
        var rows=jdbc.getJdbcTemplate().queryForList("SELECT r.secret_hash AS hash FROM protocolia_password_reset r JOIN "+a.table()+" a ON a."+a.identityColumn()+"::text=r.account_id WHERE a."+a.loginColumn()+"=?",login);
        if(rows.isEmpty())return reply(401,"Temporary password is not valid");
        String stored=(String)rows.get(0).get("hash");boolean matches=AccountTokens.verify(current,stored);
        json=jdbc.queryForObject("SELECT public.pia_managed_password_reset_complete(:login,:stored,:matches,CAST(:hash AS text))::text",
          new MapSqlParameterSource("login",login).addValue("stored",stored).addValue("matches",matches).addValue("hash",matches?AccountTokens.hash(next):null),String.class);
      }
    }catch(DataAccessException error){
      if(constraintSqlState(error,"P0400"))return reply(400,"Invalid password reset");
      throw error;
    }
    Object status=new tools.jackson.databind.ObjectMapper().readValue(json,Map.class).get("status");
    int code=status instanceof Number n?n.intValue():500;
    return switch(code){
      case 204->ResponseEntity.status(204).header("Cache-Control","no-store").build();
      case 404->reply(404,"No user found with provided username.");
      case 409->reply(409,"Unable to reset this account. Please contact an administrator");
      case 401->reply(401,"Temporary password is not valid");
      case 410->reply(410,"Your temporary password has expired. Please request another one");
      default->throw new IllegalStateException("Password reset failed");
    };
  }
  private static ResponseEntity<Object> reply(int status,String message){
    return ResponseEntity.status(status).header("Cache-Control","no-store").body(Map.of("message",message));
  }
  private ResponseEntity<Object> managedMutation(Manifest.Op op,Map<String,Object> body,Map<String,String> query,HttpServletRequest request,Authentication user){
    var a=Manifest.ACCOUNT;
    if(!Manifest.MANAGED_IDENTITY||a==null||!a.entity().equals(op.entity()))throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    String header=request.getHeader("Authorization");
    if(user==null||!user.getName().equals(request.getAttribute("protocolia.verifiedLocalAccount"))||header==null||!header.matches("Bearer [A-Za-z0-9_-]{43}"))throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
    if(user.getAuthorities().stream().noneMatch(g->g.getAuthority().equals(op.capability())))throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    String digest=AccountTokens.digest(header.substring(7));
    if(!query.isEmpty())throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    // Own password change: verify the current password against the credential
    // epoch read here; the SQL function re-checks it under lock. A rejection is
    // returned, not thrown, so its audit row commits with the transaction.
    if(op.kind().equals("managedPasswordChange")){
      var keys=Set.of("confirmPassword","currentPassword","newPassword");
      if(body==null||!body.keySet().equals(keys)||keys.stream().anyMatch(k->!(body.get(k) instanceof String v)||v.codePointCount(0,v.length())<Manifest.MANAGED_PASSWORD_MIN||v.codePointCount(0,v.length())>Manifest.MANAGED_PASSWORD_MAX||v.indexOf(0)>=0))
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid password change");
      String current=(String)body.get("currentPassword"),next=(String)body.get("newPassword");
      if(!next.equals(body.get("confirmPassword")))throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Confirm new password by repeating it in the input field");
      var rows=jdbc.getJdbcTemplate().queryForList("SELECT c.password_hash AS hash,c.auth_epoch AS epoch FROM protocolia_auth_session s JOIN protocolia_account_credential c ON c.account_id=s.account_id WHERE s.token_digest=?",digest);
      if(rows.isEmpty())return ResponseEntity.status(401).header("Cache-Control","no-store").body(Map.of("message","Invalid account token"));
      boolean matches=AccountTokens.verify(current,(String)rows.get(0).get("hash")),accepted=matches&&!next.equals(current);
      String json;
      try{json=jdbc.queryForObject("SELECT public.pia_managed_password_change(:digest,CAST(:epoch AS bigint),:accepted,CAST(:hash AS text))::text",
        new MapSqlParameterSource("digest",digest).addValue("epoch",rows.get(0).get("epoch")).addValue("accepted",accepted).addValue("hash",accepted?AccountTokens.hash(next):null),String.class);}
      catch(DataAccessException error){
        if(constraintSqlState(error,"P0409"))throw new ResponseStatusException(HttpStatus.UNAUTHORIZED,"Credential changed");
        if(constraintSqlState(error,"P0400"))throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid password change");
        throw error;
      }
      var decision=new tools.jackson.databind.ObjectMapper().readValue(json,Map.class);
      if(!Boolean.TRUE.equals(decision.get("admitted")))return ResponseEntity.status(401).header("Cache-Control","no-store").body(Map.of("message","Invalid account token"));
      if(!Boolean.TRUE.equals(decision.get("changed")))return ResponseEntity.status(400).header("Cache-Control","no-store").body(Map.of("message",matches?"New password must be different":"Current password is not valid"));
      return ResponseEntity.status(204).header("Cache-Control","no-store").build();
    }
    if(op.kind().equals("managedLogout")){
      if(body!=null&&!body.isEmpty())throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
      String json=jdbc.getJdbcTemplate().queryForObject("SELECT public.pia_managed_access(?,true)::text",String.class,digest);
      var decision=new tools.jackson.databind.ObjectMapper().readValue(json,Map.class);
      if(!Boolean.TRUE.equals(decision.get("loggedOut")))return ResponseEntity.status(401).header("Cache-Control","no-store").body(Map.of("message","Invalid account token"));
    }else{
      if(body==null||!body.keySet().equals(Set.of(a.login(),Manifest.MANAGED_ROLE_FIELD,Manifest.MANAGED_ENABLED_FIELD,"password","confirmPassword")))throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
      var entity=Manifest.ENTITIES.stream().filter(e->e.name().equals(a.entity())).findFirst().orElseThrow();
      var loginField=entity.fields().stream().filter(f->f.name().equals(a.login())).findFirst().orElseThrow();
      if(!(body.get(a.login()) instanceof String mid)||mid.codePointCount(0,mid.length())<loginField.minLength()||mid.codePointCount(0,mid.length())>loginField.maxLength()||loginField.pattern()!=null&&!Pattern.matches(loginField.pattern(),mid)||
        !(body.get(Manifest.MANAGED_ROLE_FIELD) instanceof String role)||!(body.get(Manifest.MANAGED_ENABLED_FIELD) instanceof Integer enabled)||enabled<0||enabled>1||
        !(body.get("password") instanceof String password)||password.codePointCount(0,password.length())<Manifest.MANAGED_PASSWORD_MIN||password.codePointCount(0,password.length())>Manifest.MANAGED_PASSWORD_MAX||password.indexOf(0)>=0||!password.equals(body.get("confirmPassword")))
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
      try{
        String json=jdbc.getJdbcTemplate().queryForObject("SELECT public.pia_managed_provision(?,?,?,?,?)::text",String.class,digest,mid,role,enabled,AccountTokens.hash(password));
        var decision=new tools.jackson.databind.ObjectMapper().readValue(json,Map.class);
        if(!Boolean.TRUE.equals(decision.get("admitted")))return ResponseEntity.status(403).header("Cache-Control","no-store").body(Map.of("message","Insufficient account authority"));
      }catch(DataAccessException error){
        if(constraintSqlState(error,"23505")||constraintSqlState(error,"P0409"))throw new ResponseStatusException(HttpStatus.CONFLICT,"Identity conflict");
        if(constraintSqlState(error,"P0400"))throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid identity input");
        throw error;
      }
    }
    return ResponseEntity.status(204).header("Cache-Control","no-store").build();
  }
  /** F1: the success status a create answers with (declared 200, else 201). */
  private static int createdStatus(String operation){return Manifest.CREATED_STATUS.getOrDefault(operation,201);}
  /** S26: public sign-up creates the account and its credential in one transaction. */
  private ResponseEntity<Object> accountSignUp(Manifest.Op op, Manifest.AccountOp accountOp, Map<String,Object> body, Map<String,String> query){
    var a=Manifest.ACCOUNT;
    if(a==null||!op.entity().equals(a.entity())||!op.capability().equals("public"))throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    if(!query.isEmpty()||body==null)throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    if(accountOp.signUpFields().isEmpty()||!accountOp.signUpFields().containsAll(body.keySet())||!body.keySet().containsAll(accountOp.signUpRequired()))
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid registration fields");
    String password=AccountTokens.password(body.get(accountOp.password()),accountOp.passwordMin(),accountOp.passwordMax());
    if(password==null){
      if(hasWireMessages(op,422))throw new InvalidInputField(accountOp.password(),"invalid_format",body.get(accountOp.password())==null||"".equals(body.get(accountOp.password()))?"blank":"invalid_format");
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Password must have "+accountOp.passwordMin()+" to "+accountOp.passwordMax()+" characters");
    }
    var fields=new LinkedHashMap<String,Object>(body);
    fields.remove(accountOp.password());
    var entity=Manifest.ENTITIES.stream().filter(e->e.name().equals(a.entity())).findFirst().orElseThrow();
    if(a.generatedIdentity())fields.put(entity.identity(),java.util.UUID.randomUUID().toString());
    // GEN-1: a new account always starts with the declared initial role.
    if(Manifest.ACCOUNT_ROLES!=null)fields.put(Manifest.ACCOUNT_ROLES.field(),Manifest.ACCOUNT_ROLES.initial());
    Map<String,Object> record=create(entity,op,fields,null,null,false);
    String id=String.valueOf(record.get(entity.identity()));
    jdbc.update("INSERT INTO protocolia_account_credential (account_id,password_hash) VALUES (:id,:hash)",
      new MapSqlParameterSource("id",id).addValue("hash",AccountTokens.hash(password)));
    if(accountOp.acknowledgment()!=null)
      return ResponseEntity.status(createdStatus(op.name())).header("Cache-Control","no-store").body(wrapEnvelope(accountOp,new LinkedHashMap<String,Object>(accountOp.acknowledgment())));
    return ResponseEntity.status(createdStatus(op.name())).header("Cache-Control","no-store").body(wrapEnvelope(accountOp,withToken(accountOp,published(accountOp,row(entity,id)),id)));
  }

  // Dispatch is @Transactional: row lock, profile update and password change commit together.
  private ResponseEntity<Object> accountUpdate(Manifest.Op op,Manifest.AccountOp shape,Map<String,Object> body,Map<String,String> query,String subject){
    var a=Manifest.ACCOUNT;
    if(a==null||!a.generatedIdentity()||!op.entity().equals(a.entity())||shape==null||body==null||
       !query.isEmpty()||!shape.signUpFields().containsAll(body.keySet()))throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid account update fields");
    var entity=Manifest.ENTITIES.stream().filter(e->e.name().equals(a.entity())).findFirst().orElseThrow();
    var fields=new LinkedHashMap<String,Object>(body);
    for(String name:shape.emptyToNull())if("".equals(fields.get(name)))fields.put(name,null);
    String hash=null;
    if(shape.password()!=null&&fields.containsKey(shape.password())){
      Object secret=fields.remove(shape.password());
      String password=AccountTokens.password(secret,shape.passwordMin(),shape.passwordMax());
      if(password==null){if(hasWireMessages(op,422))throw new InvalidInputField(shape.password(),"invalid_format",secret==null||"".equals(secret)?"blank":"invalid_format");throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid password");}
      hash=AccountTokens.hash(password);
    }
    validate(entity,fields,false,new java.util.HashSet<>(shape.signUpFields()));
    var args=new MapSqlParameterSource("subject",subject);
    if(jdbc.queryForList("SELECT 1 FROM "+a.table()+" WHERE "+a.identityColumn()+"=:subject FOR UPDATE",args).isEmpty())
      throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
    var assignments=new java.util.ArrayList<String>();
    for(var entry:fields.entrySet()){
      var f=entity.fields().stream().filter(x->x.name().equals(entry.getKey())).findFirst().orElseThrow();
      String param="p"+assignments.size();
      assignments.add(f.column()+"=:"+param);args.addValue(param,entry.getValue(),java.sql.Types.VARCHAR);
    }
    try{
      if(!assignments.isEmpty())jdbc.update("UPDATE "+a.table()+" SET "+String.join(",",assignments)+" WHERE "+a.identityColumn()+"=:subject",args);
      if(hash!=null&&jdbc.update("UPDATE protocolia_account_credential SET password_hash=:hash WHERE account_id=:subject",new MapSqlParameterSource("subject",subject).addValue("hash",hash))!=1)
        throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
    }catch(DataIntegrityViolationException error){
      if(constraintSqlState(error,"23505")){var issue=accountUniqueIssue(entity,op,error);if(issue!=null)throw issue;throw new ResponseStatusException(HttpStatus.CONFLICT,"Duplicate unique value",error);}
      throw error;
    }
    return ResponseEntity.ok().header("Cache-Control","no-store").body(wrapEnvelope(shape,withToken(shape,row(entity,subject),subject)));
  }

  private ResponseEntity<Object> accountProjection(Manifest.Op op,String key,Map<String,Object> body,Map<String,String> query,Authentication user,HttpServletRequest request){
    var p=Manifest.ACCOUNT_PROJECTIONS.get(op.name());
    boolean read=op.kind().equals("accountProfile");
    String subject=request.getAttribute("protocolia.verifiedLocalAccount") instanceof String id?id:null;
    if((request.getHeader("Authorization")!=null||!read)&&(subject==null||user==null||!subject.equals(user.getName())))throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
    if(!read&&user.getAuthorities().stream().noneMatch(a->a.getAuthority().equals(op.capability())))throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    if(!query.isEmpty()||body!=null&&!body.isEmpty())throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Unexpected input");
    if(key==null||key.isEmpty()||key.codePointCount(0,key.length())>255||key.indexOf(0)>=0)throw new ResponseStatusException(HttpStatus.NOT_FOUND);
    var args=new MapSqlParameterSource("key",key).addValue("subject",subject,java.sql.Types.VARCHAR);
    String column=p.lookupColumn();
    if(!read){
      var found=jdbc.queryForList("SELECT "+p.keyColumn()+" AS id FROM "+p.accountTable()+" WHERE "+p.lookupColumn()+"=:key FOR KEY SHARE",args);
      if(found.size()!=1)throw new ResponseStatusException(HttpStatus.NOT_FOUND);
      args.addValue("key",found.get(0).get("id"));column=p.keyColumn();
      try{
        if(op.kind().equals("accountRelate"))jdbc.update("INSERT INTO "+p.table()+"(source_id,target_id) VALUES (:subject,:key) ON CONFLICT(source_id,target_id) DO NOTHING",args);
        else if(op.kind().equals("accountUnrelate"))jdbc.update("DELETE FROM "+p.table()+" WHERE source_id=:subject AND target_id=:key",args);
        else throw new ResponseStatusException(HttpStatus.FORBIDDEN);
      }catch(DataIntegrityViolationException error){if(constraintSqlState(error,"23503"))throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);throw error;}
    }
    var rows=jdbc.queryForList("SELECT "+p.select()+",EXISTS(SELECT 1 FROM "+p.table()+" r WHERE r.source_id=:subject AND r.target_id=a."+p.keyColumn()+") AS \""+p.membership()+"\" FROM "+p.accountTable()+" a WHERE a."+column+"=:key",args);
    if(rows.size()!=1)throw new ResponseStatusException(HttpStatus.NOT_FOUND);
    return ResponseEntity.ok().header("Cache-Control","no-store").header("Vary","Authorization").body(Map.of(p.envelope(),rows.get(0)));
  }

  private Map<String,Object> projectRead(Manifest.ReadResponse mapping,Object value){
    if(!(value instanceof Map<?,?> row))throw new IllegalStateException("Invalid projected row");
    var projected=new LinkedHashMap<String,Object>();
    for(String key:mapping.fields()){
      if(!row.containsKey(key))throw new IllegalStateException("Missing projected read field");
      projected.put(key,row.get(key));
    }
    return projected;
  }
  private Object readResponse(Manifest.Op op,Object result){
    var mapping=Manifest.READ_RESPONSES.get(op.name());
    if(mapping==null)return result;
    // GEN-3: a create, edit or transition may project the written row too.
    if(Set.of("get","create","patchFields","patchTogether","transition").contains(op.kind()))return Map.of(mapping.envelope(),projectRead(mapping,result));
    if(!op.kind().equals("listPage")||mapping.count()==null||!(result instanceof Map<?,?> page)||
       !(page.get("items") instanceof List<?> items)||!(page.get("total") instanceof Number count))
      throw new IllegalStateException("Invalid projected page");
    return Map.of(mapping.envelope(),items.stream().map(item->projectRead(mapping,item)).toList(),mapping.count(),count);
  }

  private Object inbox(Manifest.Entity entity,Manifest.Op op,String id,Map<String,String> query,
      Map<String,Object> body,Authentication user,HttpServletRequest request) {
    if(user==null||!user.isAuthenticated())throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
    boolean read=op.kind().equals("inboxPage");
    if(body!=null||query.keySet().stream().anyMatch(k->!read||!Set.of("limit","offset").contains(k))||
        request.getParameterMap().values().stream().anyMatch(values->values.length!=1))
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    var args=new MapSqlParameterSource().addValue("issuer","demo-basic").addValue("subject",user.getName());
    String suffix;
    if(read){
      int limit,offset;
      try{
        String l=query.getOrDefault("limit","25"),o=query.getOrDefault("offset","0");
        if(!l.matches("[0-9]+")||!o.matches("[0-9]+"))throw new NumberFormatException();
        limit=Integer.parseInt(l);offset=Integer.parseInt(o);
      }catch(NumberFormatException ex){throw new ResponseStatusException(HttpStatus.BAD_REQUEST);}
      if(limit<1||limit>50||offset<0||offset>1000000)throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
      args.addValue("limit",limit).addValue("offset",offset);
      suffix="_page(:issuer,:subject,:limit,:offset)";
    }else{
      try{
        if(id==null||!id.matches("[1-9][0-9]{0,18}"))throw new NumberFormatException();
        args.addValue("id",Long.parseLong(id));
      }catch(NumberFormatException ex){throw new ResponseStatusException(HttpStatus.BAD_REQUEST);}
      suffix="_ack(:issuer,:subject,:id)";
    }
    try{
      String json=jdbc.queryForObject("SELECT protocolia_inbox_"+entity.table()+suffix+"::text",args,String.class);
      return new tools.jackson.databind.json.JsonMapper().readValue(json,Map.class);
    }catch(org.springframework.dao.DataAccessException ex){
      if(constraintSqlState(ex,"42501"))throw new ResponseStatusException(HttpStatus.FORBIDDEN);
      if(constraintSqlState(ex,"P0002"))throw new ResponseStatusException(HttpStatus.NOT_FOUND);
      if(constraintSqlState(ex,"22023"))throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
      throw ex;
    }
  }

  private String selectSql(Manifest.Entity e) {
    String columns = e.fields().stream().map(f -> f.column() + " AS \"" + f.name() + "\"")
        .reduce((a,b) -> a + "," + b).orElseThrow();
    if(Manifest.VERSIONED_ENTITIES.contains(e.name())||Manifest.OPS.stream().anyMatch(op->op.entity().equals(e.name())&&
        op.createDetails()!=null&&op.createDetails().versioned()))
      columns+=",document_version AS \"documentVersion\"";
    return "SELECT " + columns + " FROM " + e.table();
  }

  private Map<String,Object> serialized(Map<String,Object> original, Manifest.Entity e) {
    Map<String,Object> converted = new LinkedHashMap<>(original);
    for (var f : e.fields()) {
      Object value = converted.get(f.name());
      if (f.value()!=null && value!=null && !(value instanceof Map) && !(value instanceof List)) converted.put(f.name(), new tools.jackson.databind.ObjectMapper().readValue(value.toString(),Object.class));
      else if (f.type().equals("decimal") && value instanceof BigDecimal bd) converted.put(f.name(), bd.toPlainString());
      else if (f.type().equals("utcDateTime") && value instanceof Timestamp ts) converted.put(f.name(), portableTimestamp(e,f)?portableInstant(ts.toInstant()):ts.toInstant().toString());
      else if (f.type().equals("utcDateTime") && value instanceof OffsetDateTime odt) converted.put(f.name(), portableTimestamp(e,f)?portableInstant(odt.toInstant()):odt.toInstant().toString());
    }
    return converted;
  }

  // Serialize exact-ledger writes on the balance parent, THEN read the
  // journal in a separate READ COMMITTED statement after the lock. A stale
  // statement-level subquery cannot validate a concurrent committed receipt.
  private void requireConsistentExactLedger(String table,String balanceKey,String id){
    var parent=Manifest.ENTITIES.stream().filter(e->e.table().equals(table))
      .findFirst().orElse(null);
    if(parent==null)return;
    var plan=Manifest.EXACT_RECONCILIATIONS.values().stream()
      .filter(x->x.parentEntity().equals(parent.name())).findFirst().orElse(null);
    if(plan==null)return; // Legacy standalone exact debit/reverse unchanged.
    var lock=jdbc.queryForList("SELECT "+balanceKey+" FROM "+table+
      " WHERE "+balanceKey+"=:identity FOR UPDATE",Map.of("identity",id),String.class);
    if(lock.size()!=1)
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Balance resource not found");
    var snapshot=jdbc.queryForList(plan.sql(),Map.of("identity",id));
    if(snapshot.size()!=1||!Boolean.TRUE.equals(snapshot.get(0).get("balanced")))
      throw new ResponseStatusException(HttpStatus.CONFLICT,"Exact ledger reconciliation conflict");
  }
  // S2c-1b1: independent capability is checked by dispatch; the common
  // PostgreSQL function serializes parent, revalidates the ledger and inserts
  // one immutable signed correction + exact balances + audit atomically.
  private Map<String,Object> adjustExact(Manifest.Entity e,String id,
      Map<String,Object> body,Authentication actor) {
    var plan=Manifest.EXACT_RECONCILIATIONS.values().stream()
      .filter(x->x.parentEntity().equals(e.name())).findFirst().orElse(null);
    if(id==null||plan==null||body==null||body.size()!=8||
        !body.keySet().equals(Set.of("adjustmentId","delta","reason",
          "expectedOpening","expectedAvailable","expectedPostingCount",
          "expectedReversedTotal","expectedAdjustmentCount")))
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid exact adjustment request");
    var field=e.fields().stream()
      .filter(f->plan.chargeSources().contains(f.name())).findFirst().orElse(null);
    if(field==null||field.scale()==null||field.precision()==null||
      field.decimalMax()==null||!(body.get("adjustmentId") instanceof String aid)||
      aid.length()<8||aid.length()>64||aid.isBlank()||
      !(body.get("reason") instanceof String reason)||
      reason.trim().length()<12||reason.trim().length()>240||
      !(body.get("delta") instanceof String raw)||
      !raw.matches("-?(?:0|[1-9][0-9]*)(?:\\.[0-9]+)?"))
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid signed adjustment payload");
    BigDecimal delta,max;
    try{
      delta=new BigDecimal(raw).setScale(field.scale(),java.math.RoundingMode.UNNECESSARY);
      max=new BigDecimal(field.decimalMax());
    }catch(ArithmeticException|NumberFormatException ex){
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid exact decimal precision");
    }
    if(delta.signum()==0||delta.abs().compareTo(max)>0||
      raw.replaceFirst("^-","").split("\\.")[0].replaceFirst("^0+","").length()>
        field.precision()-field.scale())
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Adjustment out of range");
    var reviewed=new java.util.HashMap<String,BigDecimal>();
    for(String name:List.of("expectedOpening","expectedAvailable","expectedReversedTotal")){
      if(!(body.get(name) instanceof String value)||
          !value.matches("(?:0|[1-9][0-9]*)(?:\\.[0-9]+)?"))
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid reviewed money");
      String[] parts=value.split("\\.",-1);
      if(parts[0].replaceFirst("^0+","").length()>field.precision()-field.scale()||
          parts.length==2&&parts[1].length()>field.scale())
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid reviewed precision");
      try{
        BigDecimal amount=new BigDecimal(value).setScale(field.scale(),java.math.RoundingMode.UNNECESSARY);
        if(amount.compareTo(max)>0)
          throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Reviewed amount out of range");
        reviewed.put(name,amount);
      }catch(ArithmeticException|NumberFormatException ex){
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid reviewed decimal",ex);
      }
    }
    var counts=new java.util.HashMap<String,Long>();
    for(String name:List.of("expectedPostingCount","expectedAdjustmentCount")){
      if(!(body.get(name) instanceof String value)||
          value.length()>(name.equals("expectedPostingCount")?16:3)||
          !value.matches("(?:0|[1-9][0-9]*)"))
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid reviewed count");
      long count=Long.parseLong(value);
      if(name.equals("expectedAdjustmentCount")&&count>100)
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid adjustment count");
      counts.put(name,count);
    }
    var args=new MapSqlParameterSource().addValue("identity",id)
      .addValue("adj",aid).addValue("delta",delta)
      .addValue("reason",reason).addValue("actor",actor.getName())
      .addValue("expectedOpen",reviewed.get("expectedOpening"))
      .addValue("expectedAvailable",reviewed.get("expectedAvailable"))
      .addValue("expectedPosting",counts.get("expectedPostingCount"))
      .addValue("expectedReversed",reviewed.get("expectedReversedTotal"))
      .addValue("expectedAdjustments",counts.get("expectedAdjustmentCount"));
    try{
      jdbc.queryForList("SELECT protocolia_apply_exact_adjustment_"+e.table()+
        "(:identity,:adj,:delta,:reason,:actor,:expectedOpen,:expectedAvailable,"+
        ":expectedPosting,:expectedReversed,:expectedAdjustments)",args);
    }catch(DataAccessException ex){
      if(constraintSqlState(ex,"PZ409")||constraintSqlState(ex,"23505"))
        throw new ResponseStatusException(HttpStatus.CONFLICT,"Exact adjustment conflict",ex);
      if(constraintSqlState(ex,"P0002"))
        throw new ResponseStatusException(HttpStatus.NOT_FOUND,"Work order not found",ex);
      if(constraintSqlState(ex,"23514")||constraintSqlState(ex,"22003"))
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid exact adjustment",ex);
      throw ex;
    }
    return row(e,id,actor.getName());
  }
  private Map<String,Object> lookupExactAdjustment(Manifest.Entity e,String id,String adjustmentId,String actor){
    var plan=Manifest.EXACT_RECONCILIATIONS.values().stream()
      .filter(x->x.parentEntity().equals(e.name())).findFirst().orElse(null);
    if(plan==null||id==null||adjustmentId==null||adjustmentId.length()<8||
      adjustmentId.length()>64||adjustmentId.isBlank())
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid exact adjustment lookup identity");
    var rows=jdbc.queryForList("SELECT adjustment_id AS \"adjustmentId\","+
      "delta::text AS \"delta\",reason,'committed'::text AS \"status\" FROM "+
      "protocolia_exact_adjustment_"+e.table()+
      " WHERE parent_id=:identity AND adjustment_id=:adjustmentId AND actor=:actor",
      Map.of("identity",id,"adjustmentId",adjustmentId,"actor",actor));
    if(rows.size()!=1)throw new ResponseStatusException(HttpStatus.NOT_FOUND,
      "Committed adjustment not found for order");
    return rows.get(0);
  }
  private Map<String,Object> reconcileExact(Manifest.Op op,String id){
    if(id==null)throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    var plan=Manifest.EXACT_RECONCILIATIONS.get(op.name());
    if(plan==null)throw new IllegalStateException("Missing exact reconciliation plan");
    var result=jdbc.queryForList(plan.sql(),Map.of("identity",id));
    if(result.isEmpty())throw new ResponseStatusException(HttpStatus.NOT_FOUND);
    return result.get(0);
  }

  private Map<String,Object> sumDetails(Manifest.Op op,String id){
    if(id==null)throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    var plan=Manifest.DETAIL_SUMS.get(op.name());
    if(plan==null)throw new IllegalStateException("Missing full detail sum");
    var rows=jdbc.queryForList(plan.sql(),Map.of("identity",id));
    if(rows.isEmpty())throw new ResponseStatusException(HttpStatus.NOT_FOUND);
    return Map.of("totalUnits",String.valueOf(rows.get(0).get("totalUnits")));
  }

  private boolean commandIdentity(Object x){
    return x instanceof String text&&text.matches("[A-Za-z0-9_-]{1,40}");
  }
  private Object atomicHistory(Manifest.Op op,String id,Map<String,String> query,Authentication user,HttpServletRequest request){
    var p=Manifest.ATOMIC_HISTORIES.get(op.name());if(p==null)throw new IllegalStateException("Missing immutable history plan");
    if(p.requiredRead().stream().anyMatch(c->user.getAuthorities().stream().noneMatch(a->a.getAuthority().equals(c))))throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    String scope=verifiedTenant(user);
    if(!commandIdentity(id)||!query.keySet().equals(Set.of("limit","offset"))||request.getParameterMap().values().stream().anyMatch(v->v.length!=1))throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    int limit=historyBound(query.get("limit"),1,50),offset=historyBound(query.get("offset"),0,1000000);
    String result=jdbc.queryForObject(p.sql(),Map.of("scope",scope,"identity",id,"limit",limit,"offset",offset),String.class);
    if(result==null)throw new ResponseStatusException(HttpStatus.NOT_FOUND);
    return new tools.jackson.databind.json.JsonMapper().readValue(result,Map.class);
  }
  private int historyBound(String v,int min,int max){
    if(v==null||!v.matches("^(0|[1-9][0-9]{0,6})$"))throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    int n=Integer.parseInt(v);if(n<min||n>max)throw new ResponseStatusException(HttpStatus.BAD_REQUEST);return n;
  }
  private Object rankedTransaction(Manifest.RankedTransaction p,Map<String,Object> body){
    if(!p.functionName().matches("pia_ranked_[a-z0-9_]+"))throw new IllegalStateException("Invalid ranked function");
    var mapper=new tools.jackson.databind.json.JsonMapper();
    String payload=mapper.writeValueAsString(body);
    // Suspend the legacy dispatch transaction; the ranked command and commit
    // are a distinct serializable unit. Never retry the surrounding dispatch.
    var source=java.util.Objects.requireNonNull(jdbc.getJdbcTemplate().getDataSource());
    var manager=new org.springframework.jdbc.datasource.DataSourceTransactionManager(source);
    var tx=new org.springframework.transaction.support.TransactionTemplate(manager);
    tx.setPropagationBehavior(org.springframework.transaction.TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    tx.setIsolationLevel(org.springframework.transaction.TransactionDefinition.ISOLATION_SERIALIZABLE);
    for(int attempt=1;attempt<=3;attempt++){
      try{
        return tx.execute(status->{
          String json=jdbc.queryForObject("SELECT public."+p.functionName()+"(CAST(:body AS jsonb))::text",Map.of("body",payload),String.class);
          if(json==null)throw new ResponseStatusException(HttpStatus.CONFLICT,"Invalid command result");
          return mapper.readValue(json,Map.class);
        });
      }catch(RuntimeException error){
        // A rollback failure can wrap the original SQL exception. Do not
        // replay that outcome, even if its cause was a serialization error.
        if(error instanceof org.springframework.transaction.TransactionSystemException system&&system.getApplicationException()!=null)throw error;
        if(constraintSqlState(error,"40001")||constraintSqlState(error,"40P01")){
          if(attempt==3)throw new ResponseStatusException(HttpStatus.CONFLICT,"Transaction contention",error);
          continue;
        }
        if(constraintSqlState(error,"P0400")||constraintSqlState(error,"22P02")||constraintSqlState(error,"22P05"))throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid command input");
        if(constraintSqlState(error,"P0404"))throw new ResponseStatusException(HttpStatus.NOT_FOUND,"Selection missing");
        if(constraintSqlState(error,"P0409")||constraintSqlState(error,"23505")||constraintSqlState(error,"23503")||constraintSqlState(error,"23514")||constraintSqlState(error,"22003"))throw new ResponseStatusException(HttpStatus.CONFLICT,"Command conflict");
        if(constraintSqlState(error,"42501"))throw new ResponseStatusException(HttpStatus.FORBIDDEN,"Database authority required");
        throw error;
      }
    }
    throw new ResponseStatusException(HttpStatus.CONFLICT,"Transaction contention");
  }
  private Object atomicCommand(Manifest.Op op,Map<String,Object> body,HttpServletRequest request,Authentication user){
    var p=Manifest.ATOMIC_COMMANDS.stream().filter(c->c.name().equals(op.name())).findFirst().orElse(null);
    if(p==null)throw new IllegalStateException("Missing atomic command plan");
    if(p.requiredRead().stream().anyMatch(c->user.getAuthorities().stream().noneMatch(a->a.getAuthority().equals(c))))
      throw new ResponseStatusException(HttpStatus.FORBIDDEN,"Insufficient related resource read authority");
    String scope=verifiedTenant(user),actor=user.getName();
    if(!commandIdentity(scope)||!commandIdentity(actor))throw new ResponseStatusException(HttpStatus.UNAUTHORIZED,"Unsupported command identity");
    if(body==null||!request.getParameterMap().isEmpty()||body.size()!=p.parameters().size()+1||
       !commandIdentity(body.get("command"))||p.parameters().stream().anyMatch(x->!body.containsKey(x.name())))
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid command input");
    var payload=new LinkedHashMap<String,String>();
    for(var x:p.parameters()){
      Object raw=body.get(x.name());
      if(!(raw instanceof String text))throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid command input");
      if(x.type().equals("id")?!commandIdentity(text):text.length()>32||!text.matches("^(0|-?[1-9][0-9]*)$")||!new BigInteger(text).toString().equals(text))
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid command input");
      payload.put(x.name(),text);
    }
    var json=new tools.jackson.databind.json.JsonMapper();
    var args=new MapSqlParameterSource().addValue("scope",scope).addValue("actor",actor).addValue("command",body.get("command")).addValue("payload",json.writeValueAsString(payload));
    try{
      String result=jdbc.queryForObject("SELECT public."+p.functionName()+"(:scope,:actor,:command,CAST(:payload AS jsonb))::text",args,String.class);
      return json.readValue(result,Map.class);
    }catch(DataAccessException error){
      if(constraintSqlState(error,"PZ404"))throw new ResponseStatusException(HttpStatus.NOT_FOUND);
      if(constraintSqlState(error,"PZ409"))throw new ResponseStatusException(HttpStatus.CONFLICT,"Command conflict");
      if(constraintSqlState(error,"PZ400"))throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid command input");
      throw error;
    }
  }
  private String exactInteger(Object value,Manifest.ExactBound bound){
    if(!(value instanceof String text)||text.length()>32||!text.matches("^(0|-?[1-9][0-9]*)$"))
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid exact integer");
    BigInteger n=new BigInteger(text);
    if(!n.toString().equals(text)||n.compareTo(new BigInteger(bound.min()))<0||n.compareTo(new BigInteger(bound.max()))>0)
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Projection bound");
    return text;
  }
  private Map<String,Object> exactTablePreview(Manifest.Op op,Map<String,Object> body,HttpServletRequest request){
    var p=Manifest.EXACT_TABLES.get(op.name());
    if(p==null)throw new IllegalStateException("Missing exact table plan");
    if(body==null||!request.getParameterMap().isEmpty()||body.size()!=p.parameters().size()||
       p.parameters().stream().anyMatch(x->!body.containsKey(x.name())))
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid projection input");
    var args=new MapSqlParameterSource();
    int index=0,expected=0;
    for(var x:p.parameters()){
      String value=exactInteger(body.get(x.name()),x);
      args.addValue("p"+(++index),value);
      if(x.name().equals(p.count()))expected=Integer.parseInt(value);
    }
    var rows=jdbc.queryForList(p.sql(),args);
    if(rows.size()!=expected)throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Projection condition not satisfied");
    var items=new ArrayList<Map<String,Object>>();
    for(var row:rows){
      if(row.size()!=p.columns().size())throw new IllegalStateException("Projection result shape");
      var item=new LinkedHashMap<String,Object>();
      for(var x:p.columns())item.put(x.name(),exactInteger(row.get(x.name()),x));
      items.add(item);
    }
    return Map.of("items",items);
  }
  private Map<String,Object> completedOrderDurationPage(Manifest.Op op,String id,Map<String,String> query,Authentication user,HttpServletRequest request){
    var p=Manifest.DURATION_REPORTS.get(op.name());
    if(p==null)throw new IllegalStateException("Missing duration report plan");
    if(user==null||p.requiredRead().stream().anyMatch(c->user.getAuthorities().stream().noneMatch(a->a.getAuthority().equals(c))))throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    if(id==null||id.isBlank()||id.length()>40||!Set.of("limit","offset").containsAll(query.keySet())||
       request.getParameterMap().values().stream().anyMatch(v->v.length!=1))throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    int limit,offset;try{
      String l=query.getOrDefault("limit","25"),o=query.getOrDefault("offset","0");
      if(!l.matches("-?[0-9]+")||!o.matches("-?[0-9]+"))throw new NumberFormatException();
      limit=Integer.parseInt(l);offset=Integer.parseInt(o);
    }catch(NumberFormatException ex){throw new ResponseStatusException(HttpStatus.BAD_REQUEST);}
    if(limit<1||limit>50||offset<0||offset>1000000)throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    var args=new MapSqlParameterSource().addValue("identity",id).addValue("limit",limit).addValue("offset",offset);
    String json=jdbc.queryForObject("SELECT ("+p.sql()+")::text",args,String.class);
    if(json==null)throw new ResponseStatusException(HttpStatus.NOT_FOUND);
    Map<String,Object> value=new tools.jackson.databind.json.JsonMapper().readValue(json,Map.class);
    if("invalid-chronology".equals(value.get("status")))throw new ResponseStatusException(HttpStatus.CONFLICT);
    if(!"ready".equals(value.get("status")))throw new IllegalStateException("Invalid duration report status");
    var page=new LinkedHashMap<String,Object>(value);page.remove("status");return page;
  }
  private Map<String,Object> groupedStockPage(Manifest.Op op,String id,Map<String,String> query,Authentication user){
    var p=Manifest.GROUPED_STOCK.get(op.name());
    if(p==null||user==null||p.requiredRead().stream().anyMatch(c->user.getAuthorities().stream().noneMatch(a->a.getAuthority().equals(c))))throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    if(id==null||id.isBlank()||id.length()>40||!Set.of("limit","offset").containsAll(query.keySet()))throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    int limit,offset;try{limit=Integer.parseInt(query.getOrDefault("limit","25"));offset=Integer.parseInt(query.getOrDefault("offset","0"));}catch(NumberFormatException ex){throw new ResponseStatusException(HttpStatus.BAD_REQUEST);}
    if(limit<1||limit>50||offset<0||offset>1000000)throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    var args=new MapSqlParameterSource().addValue("identity",id).addValue("limit",limit).addValue("offset",offset);
    String json=jdbc.queryForObject("SELECT ("+p.sql()+")::text",args,String.class);
    if(json==null)throw new ResponseStatusException(HttpStatus.NOT_FOUND);
    return new tools.jackson.databind.json.JsonMapper().readValue(json,Map.class);
  }
  private Map<String,Object> sumRelated(Manifest.Op op,String id){
    if(id==null)throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    var plan=Manifest.RELATED_SUMS.get(op.name());
    if(plan==null)throw new IllegalStateException("Missing authorized aggregate plan");
    // Single MVCC snapshot of parent and all active related records.
    var result=jdbc.queryForList(plan.sql(),Map.of("identity",id));
    if(result.isEmpty())throw new ResponseStatusException(HttpStatus.NOT_FOUND);
    return Map.of("totalUnits",String.valueOf(result.get(0).get("totalUnits")));
  }

  private Map<String,Object> row(Manifest.Entity e, String id) {
    return row(e,id,null);
  }
  /** GEN-2: a server-assigned int32 identity is bound as INTEGER (already validated as canonical int32). */
  private static Object keyValue(Manifest.Entity e,String id){
    return id!=null&&Manifest.SERVER_IDENTITIES.contains(e.name())?Integer.valueOf(id):id;
  }
  private static void requireIntegerPath(Manifest.Op op,String value){
    if(!Manifest.INTEGER_PATHS.containsKey(op.name()))return;
    String name=Manifest.INTEGER_PATHS.get(op.name());
    boolean valid=value!=null&&value.matches("^(0|-?[1-9][0-9]{0,9})$");
    if(valid){long n=Long.parseLong(value);valid=n>=Integer.MIN_VALUE&&n<=Integer.MAX_VALUE;}
    if(!valid)throw new InvalidInputField(name,"invalid_type");
  }
  /** Rows only their owner may read (S26: an owner scope "writes" keeps reads open). */
  private static boolean privateOwner(Manifest.Entity e) {
    return e.ownerField()!=null&&!Manifest.OWNER_SHARED_READS.contains(e.name());
  }
  private String visibility(Manifest.Entity e,boolean reviewer) {
    var review=Manifest.REVIEWS.get(e.name());
    return "("+e.ownerColumn()+"=:owner"+(reviewer&&review!=null?" OR "+review.column()+"=:owner":"")+")";
  }
  private Map<String,Object> row(Manifest.Entity e, String id, String subject) {
    return row(e,id,subject,false);
  }
  private Map<String,Object> row(Manifest.Entity e, String id, String subject,boolean reviewer) {
    return row(e,id,subject,reviewer,null);
  }
  // F2: the SQL predicate that keeps only rows the caller may read.
  private String sharedReadPredicate(Manifest.Entity e,MapSqlParameterSource args,Authentication access){
    var plan=Manifest.SHARED_ACCESS.get(e.name());
    if(plan==null||!plan.function().matches("[a-z_][a-z0-9_]{0,62}"))throw new IllegalStateException("Shared access plan mismatch");
    if(access==null||!access.isAuthenticated())throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
    args.addValue("accessSubject",access.getName()).addValue("accessBypass",plan.override()!=null&&granted(access,plan.override()));
    return plan.function()+"(:accessSubject,:accessBypass,"+e.identityColumn()+") >= "+READ_LEVEL.get();
  }
  private Map<String,Object> row(Manifest.Entity e, String id, String subject,boolean reviewer,Authentication access) {
    if (id == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    if(privateOwner(e) && subject==null)throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    try {
      String tenant=currentTenant(e);
      String condition=(!privateOwner(e)?"":" AND "+visibility(e,reviewer))+
        (tenant==null?"":" AND "+scopeColumn(e)+"=:tenant");
      var args=new MapSqlParameterSource().addValue("key",keyValue(e,id));
      if(privateOwner(e))args.addValue("owner",subject);
      if(tenant!=null)args.addValue("tenant",tenant);
      String read=Manifest.CONTEXTUAL_READS.get(e.name());
      if(read!=null){
        if(subject==null||tenant==null)throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        args.addValue("subject",subject);
        condition+=" AND public."+read+"(:tenant,:subject,"+e.identityColumn()+")";
      }
      // F2: a row the caller may not read is answered as missing.
      if(access!=null)condition+=" AND "+sharedReadPredicate(e,args,access);
      return serialized(jdbc.queryForMap(
          selectSql(e) + " WHERE " + e.identityColumn() + " = :key"+condition,
          args), e);
    } catch (EmptyResultDataAccessException ex) {
      throw new ResponseStatusException(HttpStatus.NOT_FOUND);
    }
  }

  private static OffsetDateTime parsePortableTimestamp(String value) {
    if(!value.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(?:\\.[0-9]{1,3})?(?:Z|[+-][0-9]{2}:[0-9]{2})"))
      throw new IllegalArgumentException("Invalid date-time");
    var parsed=OffsetDateTime.parse(value,java.time.format.DateTimeFormatter.ISO_OFFSET_DATE_TIME);
    int utcYear=parsed.withOffsetSameInstant(java.time.ZoneOffset.UTC).getYear();
    if(parsed.getYear()<1||utcYear<1||utcYear>9999)throw new IllegalArgumentException("Invalid date-time");
    return parsed;
  }
  private static boolean serverTimestamp(Manifest.Entity e,Manifest.Field f){
    return Manifest.SERVER_TIMESTAMP_FIELDS.contains(e.name()+"."+f.name());
  }
  private static boolean portableTimestamp(Manifest.Entity e,Manifest.Field f){
    return Manifest.PORTABLE_TIMESTAMP_FIELDS.contains(e.name()+"."+f.name());
  }
  private static String portableInstant(java.time.Instant value){
    return new java.time.format.DateTimeFormatterBuilder().appendInstant(3).toFormatter().format(value);
  }
  private static void settleIssues(List<InvalidInputField> collected){
    if(collected.isEmpty())return;
    var first=collected.get(0);
    first.all=collected.stream().map(x->new String[]{x.field,x.code,x.wireCode}).toList();
    throw first;
  }
  private void validate(Manifest.Entity e, Map<String,Object> body, boolean create, Set<String> writable) {
    if (body == null || !writable.containsAll(body.keySet())) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unknown input property");
    // GEN-7: field checks that do not depend on each other are collected, so a
    // declared issue list can name all of them; cross-field rules run after.
    List<InvalidInputField> collected=new ArrayList<>();
    if (create) {
      for (var f : e.fields()) if (f.required() && !serverTimestamp(e,f) && !f.computed() && !body.containsKey(f.name()) && f.initial()==null &&
          !(Manifest.SERVER_IDENTITIES.contains(e.name())&&f.name().equals(e.identity())))
        collected.add(new InvalidInputField(f.name(),"required"));
    }
    if (create) for (var f : e.fields()) {
      if (f.requiredSource() == null || !f.requiredValue().equals(body.get(f.requiredSource()))) continue;
      Object candidate=body.get(f.name());
      if (!(candidate instanceof String text) || text.isBlank())
        collected.add(new InvalidInputField(f.name(),"required"));
    }
    if(create)for(var f:e.fields()){
      if(f.forbidSource()!=null&&f.forbidValue().equals(body.get(f.forbidSource()))&&body.containsKey(f.name()))
        collected.add(new InvalidInputField(f.name(),"invalid_combination"));
    }
    for (var input : body.entrySet()) try {
      var f = e.fields().stream().filter(x -> x.name().equals(input.getKey())).findFirst()
          .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unknown field"));
      Object v = input.getValue();
      if (create && f.initial() != null && !f.initial().equals(v))
        throw new InvalidInputField(f.name(),"invalid_initial");
      if (v == null) {
        if (!f.nullable()) throw new InvalidInputField(f.name(),"required");
        continue;
      }
      if (f.value()!=null) {
        var issue=structuredIssue(f,v);
        if(issue!=null)throw new InvalidInputField(issue[0],issue[1]);
        continue;
      }
      if (f.type().equals("string")) {
        if (!(v instanceof String s) || (s.isBlank()&&!(f.allowEmptyText()&&s.isEmpty())) ||
            (f.minLength()!=null && s.length() < f.minLength()) ||
            (f.maxLength()!=null && s.length() > f.maxLength()) ||
             (f.pattern()!=null && !Pattern.matches(f.pattern(),s)))
          throw new InvalidInputField(f.name(),v instanceof String?"invalid_format":"invalid_type",v instanceof String blankText&&blankText.isBlank()?"blank":v instanceof String?"invalid_format":"invalid_type");
        if (!f.choices().isEmpty() && !f.choices().contains(v))
          throw new InvalidInputField(f.name(),"invalid_choice");
      } else if (f.type().equals("int32")) {
        if (!(v instanceof Integer n) || (f.min()!=null && n < f.min()) || (f.max()!=null && n > f.max()))
          throw new InvalidInputField(f.name(),v instanceof Integer?"out_of_range":"invalid_type");
      } else if (f.type().equals("decimal")) {
        if (!(v instanceof String s))throw new InvalidInputField(f.name(),"invalid_type");
        if (s.length() > f.precision()+f.scale()+4 ||
            !Pattern.matches("^-?(?:0|[1-9][0-9]*)(?:[.][0-9]+)?$",s))
          throw new InvalidInputField(f.name(),"invalid_format");
        String positive=s.startsWith("-")?s.substring(1):s;
        int dot=positive.indexOf('.');
        String integerPart=dot<0?positive:positive.substring(0,dot);
        int fractionalDigits=dot<0?0:positive.length()-dot-1;
        if(integerPart.replaceFirst("^0+","").length()>f.precision()-f.scale())
          throw new InvalidInputField(f.name(),"out_of_range");
        if(fractionalDigits>f.scale())throw new InvalidInputField(f.name(),"invalid_format");
        BigDecimal decimal=new BigDecimal(s);
        if((f.decimalMin()!=null && decimal.compareTo(new BigDecimal(f.decimalMin()))<0) ||
           (f.decimalMax()!=null && decimal.compareTo(new BigDecimal(f.decimalMax()))>0))
          throw new InvalidInputField(f.name(),"out_of_range");
      } else if (f.type().equals("boolean")) {
        if (!(v instanceof Boolean)) throw new InvalidInputField(f.name(),"invalid_type");
      } else if (f.type().equals("utcDateTime")) {
        if (!(v instanceof String s)) throw new InvalidInputField(f.name(),"invalid_type");
        try { if(portableTimestamp(e,f))parsePortableTimestamp(s);else OffsetDateTime.parse(s); } catch (RuntimeException ex) { throw new InvalidInputField(f.name(),"invalid_format"); }
      } else {
        throw new IllegalStateException("Unsupported field type");
      }
    } catch(InvalidInputField issue){collected.add(issue);} catch(RuntimeException refusal){settleIssues(collected);throw refusal;}
    settleIssues(collected);
    if(create)for(var field : e.fields()){
      if(field.afterField()==null)continue;
      String startValue=(String)body.get(field.afterField());
      String strict="^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(?:[.]\\d{1,3})?(?:Z|[+-]\\d{2}:\\d{2})$";
      if(!Pattern.matches(strict,startValue))
        throw new InvalidInputField(field.afterField(),"invalid_format");
      if(!body.containsKey(field.name()))continue;
      String endValue=(String)body.get(field.name());
      if(!Pattern.matches(strict,endValue))
        throw new InvalidInputField(field.name(),"invalid_format");
      OffsetDateTime start=OffsetDateTime.parse(startValue);
      OffsetDateTime end=OffsetDateTime.parse(endValue);
      // Match the milliseconds used by the generated JS runtime and React.
      if(!end.toInstant().truncatedTo(java.time.temporal.ChronoUnit.MILLIS)
             .isAfter(start.toInstant().truncatedTo(java.time.temporal.ChronoUnit.MILLIS)))
        throw new InvalidInputField(field.name(),"invalid_order");
    }
    if(create)for(var field : e.fields()){
      if(field.greaterThanField()==null||!body.containsKey(field.name()))continue;
      Object source=body.get(field.greaterThanField()),target=body.get(field.name());
      if(field.type().equals("decimal")){
        if(!(source instanceof String left)||!(target instanceof String right))
          throw new InvalidInputField(field.name(),"invalid_type");
        if(new BigDecimal(right).compareTo(new BigDecimal(left))<=0)
          throw new InvalidInputField(field.name(),"invalid_comparison");
      }else{
        if(!(source instanceof Integer start))
          throw new InvalidInputField(field.greaterThanField(),"invalid_type");
        if(!(target instanceof Integer end)||end<=start)
          throw new InvalidInputField(field.name(),"invalid_comparison");
      }
    }
  }

  private Object sqlValue(Manifest.Field f, Object v) {
    if (f.value()!=null && link(f)==null) return jsonValue(f,v);
    if (v instanceof String s && f.type().equals("utcDateTime")) return OffsetDateTime.parse(s);
    if (v instanceof String s && f.type().equals("decimal")) return new BigDecimal(s);
    return v;
  }

  private Map<String,Object> commitPricedDocument(Manifest.Entity entity,Map<String,Object> body,Authentication user) {
    var p=Manifest.PRICED_DOCUMENT;
    if(p==null||!p.functionName().matches("public[.]\"protocolia_commit_[a-z0-9_]+\""))
      throw new IllegalStateException("Unbound priced document");
    if(user==null||user.getAuthorities().stream().noneMatch(a->a.getAuthority().equals(p.catalogWrite()))||p.requiredRead().stream().anyMatch(cap->user.getAuthorities().stream().noneMatch(a->a.getAuthority().equals(cap))))
      throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    var keys=Set.of(entity.identity(),p.scope(),p.tender(),p.rows());
    if(body==null||!body.keySet().equals(keys))
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    Object id=body.get(entity.identity()),scope=body.get(p.scope()),tender=body.get(p.tender()),rows=body.get(p.rows());
    if(!pricedText(id)||!pricedText(scope)||!(tender instanceof Integer amount)||amount<0||amount>2000000000||
      !(rows instanceof List<?> list)||list.isEmpty()||list.size()>20)
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    var rowKeys=p.expectedPrice().isEmpty()?Set.of(p.catalogRef(),p.units()):Set.of(p.catalogRef(),p.units(),p.expectedPrice());
    for(Object value:list){
      if(!(value instanceof Map<?,?> row)||!row.keySet().equals(rowKeys)||
        !pricedText(row.get(p.catalogRef()))||!(row.get(p.units()) instanceof Integer units)||units<1||units>1000||
        (!p.expectedPrice().isEmpty()&&(!(row.get(p.expectedPrice()) instanceof Integer reviewed)||reviewed<1||reviewed>100000)))
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    }
    var mapper=new tools.jackson.databind.json.JsonMapper();
    var args=new MapSqlParameterSource().addValue("id",id).addValue("scope",scope).addValue("tender",amount)
      .addValue("rows",mapper.writeValueAsString(list));
    try{
      String json=jdbc.queryForObject("SELECT "+p.functionName()+"(:id,:scope,:tender,CAST(:rows AS jsonb))::text",args,String.class);
      return mapper.readValue(json,Map.class);
    }catch(DataAccessException ex){
      if(constraintSqlState(ex,"23505")||constraintSqlState(ex,"23514"))
        throw new ResponseStatusException(HttpStatus.CONFLICT,"Priced document conflict",ex);
      if(constraintSqlState(ex,"22023"))throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
      if(constraintSqlState(ex,"42501"))throw new ResponseStatusException(HttpStatus.FORBIDDEN);
      throw ex;
    }
  }
  private Map<String,Object> placeGroupedDocument(Map<String,Object> body,Authentication user){
    var p=Manifest.GROUPED_PLACEMENT;
    if(p==null||!p.functionName().matches("public[.]\"protocolia_place_[a-z0-9_]+\""))throw new IllegalStateException("Unbound grouped placement");
    if(user==null||p.required().stream().anyMatch(c->user.getAuthorities().stream().noneMatch(a->a.getAuthority().equals(c))))throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    if(body==null||!body.keySet().equals(Set.of(p.batch(),p.store(),"lines")))throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    Object batch=body.get(p.batch()),store=body.get(p.store()),rows=body.get("lines");
    if(!pricedText(batch)||!pricedText(store)||!(rows instanceof List<?> list)||list.isEmpty()||list.size()>20)throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    for(Object value:list)if(!(value instanceof Map<?,?> row)||!row.keySet().equals(Set.of("product","units"))||!pricedText(row.get("product"))||!(row.get("units") instanceof Integer units)||units<1||units>100)throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    var mapper=new tools.jackson.databind.json.JsonMapper();
    var args=new MapSqlParameterSource().addValue("batch",batch).addValue("store",store).addValue("rows",mapper.writeValueAsString(list)).addValue("actor",user.getName());
    try{String json=jdbc.queryForObject("SELECT "+p.functionName()+"(:batch,:store,CAST(:rows AS jsonb),:actor)::text",args,String.class);return mapper.readValue(json,Map.class);}
    catch(DataAccessException ex){if(constraintSqlState(ex,"23505")||constraintSqlState(ex,"23514"))throw new ResponseStatusException(HttpStatus.CONFLICT,"Placement conflict",ex);if(constraintSqlState(ex,"22023"))throw new ResponseStatusException(HttpStatus.BAD_REQUEST);if(constraintSqlState(ex,"42501"))throw new ResponseStatusException(HttpStatus.FORBIDDEN);throw ex;}
  }
  private Map<String,Object> receiveFrozenOrder(Manifest.Entity entity,Map<String,Object> body,Authentication user){
    var p=Manifest.FROZEN_RECEIPT;
    if(p==null||!p.functionName().matches("public[.]\"protocolia_receive_[a-z0-9_]+\""))throw new IllegalStateException("Unbound frozen receipt");
    if(user==null||p.required().stream().anyMatch(cap->user.getAuthorities().stream().noneMatch(a->a.getAuthority().equals(cap))))throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    if(body==null||!body.keySet().equals(p.version()==null?Set.of(entity.identity(),p.order(),p.confirmation()):Set.of(entity.identity(),p.order(),p.version(),p.confirmation())))throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    Object id=body.get(entity.identity()),order=body.get(p.order()),version=p.version()==null?null:body.get(p.version()),confirmation=body.get(p.confirmation());
    if(!pricedText(id)||!pricedText(order)||(p.version()!=null&&(!(version instanceof Integer reviewed)||reviewed<1))||!"complete".equals(confirmation))throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    var args=new MapSqlParameterSource().addValue("id",id).addValue("order",order).addValue("version",version,java.sql.Types.INTEGER).addValue("confirmation",confirmation).addValue("actor",user.getName());
    try{
      String json=jdbc.queryForObject("SELECT "+p.functionName()+"(:id,:order,:version,:confirmation,:actor)::text",args,String.class);
      return new tools.jackson.databind.json.JsonMapper().readValue(json,Map.class);
    }catch(DataAccessException ex){
      if(constraintSqlState(ex,"23505")||constraintSqlState(ex,"23514"))throw new ResponseStatusException(HttpStatus.CONFLICT,"Receipt conflict",ex);
      if(constraintSqlState(ex,"22023"))throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
      if(constraintSqlState(ex,"42501"))throw new ResponseStatusException(HttpStatus.FORBIDDEN);
      throw ex;
    }
  }
  private boolean pricedText(Object value){
    return value instanceof String text&&!text.isBlank()&&text.length()<=40;
  }
  private boolean constraintSqlState(Throwable error, String state) {
    for (Throwable cause=error;cause!=null;cause=cause.getCause())
      if (cause instanceof SQLException sql && state.equals(sql.getSQLState())) return true;
    return false;
  }

  private int parseDocumentVersion(String header) {
    if(header==null||!header.matches("\"[1-9][0-9]{0,9}\""))
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Expected a strong If-Match document version");
    try{
      int version=Integer.parseInt(header.substring(1,header.length()-1));
      if(version<1)throw new NumberFormatException();
      return version;
    }catch(NumberFormatException error){
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid document version",error);
    }
  }

  private void assertDocumentVersion(Manifest.Entity parent,String id,String ifMatch) {
    int expected=parseDocumentVersion(ifMatch);
    var creator=Manifest.OPS.stream().filter(o->o.entity().equals(parent.name())&&
      o.createDetails()!=null&&o.createDetails().versioned()).findFirst().orElse(null);
    var closure=creator==null?null:creator.createDetails();
    String column=closure==null||closure.closeField().isEmpty()?"":parent.fields().stream()
      .filter(x->x.name().equals(closure.closeField())).findFirst().orElseThrow().column();
    var values=jdbc.queryForList("SELECT document_version"+
      (column.isEmpty()?"":","+column+" AS document_state")+" FROM "+parent.table()+
      " WHERE "+parent.identityColumn()+"=:id FOR UPDATE",Map.of("id",id));
    if(values.size()!=1)
      throw new ResponseStatusException(HttpStatus.NOT_FOUND,"Versioned document not found");
    if(((Number)values.get(0).get("document_version")).intValue()!=expected)
      throw new ResponseStatusException(HttpStatus.CONFLICT,"Stale document version");
    if(!column.isEmpty()&&closure.closeState().equals(values.get(0).get("document_state")))
      throw new ResponseStatusException(HttpStatus.CONFLICT,"Document already closed");
  }

  private void incrementDocumentVersion(Manifest.Entity parent,String id) {
    int changed=jdbc.update("UPDATE "+parent.table()+
      " SET document_version=document_version+1 WHERE "+parent.identityColumn()+
      "=:id AND document_version<2147483647",Map.of("id",id));
    if(changed!=1)
      throw new ResponseStatusException(HttpStatus.CONFLICT,"Document version exhausted");
  }

  private static String resourceSlug(Object value){
    if(!(value instanceof String source))throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid alias source");
    String slug=source.replaceAll("[^A-Za-z0-9]+","-").replaceAll("^-+|-+$","").toLowerCase(java.util.Locale.ROOT);
    if(slug.isEmpty())throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Alias source requires at least one ASCII letter or digit");
    return slug;
  }
  private static String resourceAliasValue(Object value,String id,int prefixMax){
    String base=resourceSlug(value);
    if(prefixMax==0)return base;
    if(prefixMax<1||prefixMax>63||!id.matches("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"))throw new IllegalStateException("Invalid digest alias plan");
    try{
      byte[] digest=java.security.MessageDigest.getInstance("SHA-256").digest(id.getBytes(StandardCharsets.UTF_8));
      return base.substring(0,Math.min(base.length(),prefixMax)).replaceAll("-+$","")+"-"+java.util.HexFormat.of().formatHex(digest);
    }catch(java.security.NoSuchAlgorithmException ex){throw new IllegalStateException(ex);}
  }
  // dispatch() owns the transaction. Write and projection use the same
  // connection and the immutable UUID returned by the guarded write.
  private ResponseEntity<Object> resourceChildrenOperation(Manifest.Op op,String key,String childKey,Map<String,Object> body,Map<String,String> query,Authentication user,HttpServletRequest request){
    var p=Manifest.RESOURCE_CHILDREN.get(op.name());
    String projection=Manifest.RELATED_READ_SQL.get(op.name());
    if(p==null||projection==null||!"local-account".equals(Manifest.PRINCIPAL_READ_ISSUERS.get(op.name())))throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    boolean listing=op.kind().equals("resourceChildList"),create=op.kind().equals("resourceChildCreate");
    String subject=null;
    if(request.getHeader("Authorization")!=null||!listing){
      if(!(request.getAttribute("protocolia.verifiedLocalAccount") instanceof String id)||user==null||!id.equals(user.getName()))throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
      subject=id;
    }
    if(!query.isEmpty()||!create&&body!=null&&!body.isEmpty())throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    if(key==null||key.isEmpty()||key.indexOf(0)>=0)throw new ResponseStatusException(HttpStatus.NOT_FOUND);
    if(listing){
      var rows=jdbc.queryForList(projection,new MapSqlParameterSource().addValue("key",key).addValue("principal",subject,java.sql.Types.VARCHAR));
      if(rows.size()!=1)throw new ResponseStatusException(HttpStatus.NOT_FOUND);
      return ResponseEntity.ok().header("Cache-Control","no-store").header("Vary","Authorization").body(new tools.jackson.databind.json.JsonMapper().readValue((String)rows.get(0).get("result"),Map.class));
    }
    String value=null;int childId=0;
    if(create){
      if(body==null||body.size()!=1||!(body.get(p.body()) instanceof String text)||text.codePointCount(0,text.length())<1||text.codePointCount(0,text.length())>p.maxLength()||text.indexOf(0)>=0){
        if(hasWireMessages(op,422))throw new InvalidInputField(p.body(),"invalid_format",body==null||body.get(p.body())==null||"".equals(body.get(p.body()))?"blank":"invalid_format");
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid child text");
      }
      value=text;
    }else{
      if(!op.kind().equals("resourceChildDelete")||childKey==null||!childKey.matches("[0-9]+"))throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
      try{childId=Integer.parseInt(childKey);}catch(NumberFormatException ex){throw new ResponseStatusException(HttpStatus.BAD_REQUEST);}
      if(childId<1)throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    }
    var ids=jdbc.queryForList("SELECT "+p.resourceKey()+" FROM "+p.resourceTable()+" WHERE "+p.alias()+"=:key FOR UPDATE",Map.of("key",key),String.class);
    if(ids.size()!=1)throw new ResponseStatusException(HttpStatus.NOT_FOUND);
    String parent=ids.get(0);
    if(!create){
      var aliasPlan=Manifest.RESOURCE_ALIASES.get(op.entity());
      if(aliasPlan!=null&&aliasPlan.forbiddenOwner()){
        var child=jdbc.queryForList("SELECT author_id FROM "+p.table()+" WHERE parent_id=:parent AND child_id=:child FOR UPDATE",Map.of("parent",parent,"child",childId),String.class);
        if(child.size()!=1){
          if(hasWireMessages(op,404))throw new InvalidInputField(HttpStatus.NOT_FOUND,p.single(),"missing_child","missing_child");
          throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }
        if(!subject.equals(child.get(0)))throw new OwnerRefusal();
      }
      if(jdbc.update("DELETE FROM "+p.table()+" WHERE parent_id=:parent AND child_id=:child AND author_id=:subject",Map.of("parent",parent,"child",childId,"subject",subject))!=1)throw new ResponseStatusException(HttpStatus.NOT_FOUND);
      return ResponseEntity.noContent().header("Cache-Control","no-store").header("Vary","Authorization").build();
    }
    try{
      childId=jdbc.queryForObject("INSERT INTO "+p.table()+" (parent_id,author_id,body) VALUES (:parent,:subject,:body) RETURNING child_id",Map.of("parent",parent,"subject",subject,"body",value),Integer.class);
    }catch(DataIntegrityViolationException ex){if(constraintSqlState(ex,"23503"))throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);throw ex;}
    var rows=jdbc.queryForList(projection,new MapSqlParameterSource().addValue("key",parent).addValue("child",childId).addValue("principal",subject));
    if(rows.size()!=1)throw new IllegalStateException("Missing child projection");
    return ResponseEntity.status(p.createStatus()).header("Cache-Control","no-store").header("Vary","Authorization").body(new tools.jackson.databind.json.JsonMapper().readValue((String)rows.get(0).get("result"),Map.class));
  }
  private Object resourceMembershipMutation(Manifest.Op op,String key,String subject){
    var p=Manifest.RESOURCE_MEMBERSHIPS.get(op.name());
    String projection=Manifest.RELATED_READ_SQL.get(op.name());
    if(p==null||projection==null||!"local-account".equals(Manifest.PRINCIPAL_READ_ISSUERS.get(op.name()))||subject==null)throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    if(key==null||key.isEmpty())throw new ResponseStatusException(HttpStatus.NOT_FOUND);
    var ids=jdbc.queryForList("SELECT "+p.resourceKey()+" FROM "+p.resourceTable()+" WHERE "+p.alias()+"=:key FOR UPDATE",Map.of("key",key),String.class);
    if(ids.size()!=1)throw new ResponseStatusException(HttpStatus.NOT_FOUND);
    String id=ids.get(0);var args=Map.of("subject",subject,"id",id);
    if(op.kind().equals("resourceRelate"))jdbc.update("INSERT INTO "+p.table()+" (source_id,target_id) VALUES (:subject,:id) ON CONFLICT (source_id,target_id) DO NOTHING",args);
    else if(op.kind().equals("resourceUnrelate"))jdbc.update("DELETE FROM "+p.table()+" WHERE source_id=:subject AND target_id=:id",args);
    else throw new IllegalStateException("Invalid membership operation");
    var rows=jdbc.queryForList(projection,new MapSqlParameterSource().addValue("key",id).addValue("principal",subject));
    if(rows.size()!=1)throw new IllegalStateException("Missing membership projection");
    return new tools.jackson.databind.json.JsonMapper().readValue((String)rows.get(0).get("result"),Map.class);
  }
  private Object projectedResourceMutation(Manifest.Entity e,Manifest.Op op,String key,Map<String,Object> body,String subject){
    var a=Manifest.RESOURCE_ALIASES.get(e.name());
    var edits=Manifest.PROJECTED_MUTATIONS.get(op.name());
    String projection=Manifest.RELATED_READ_SQL.get(op.name());
    if(a==null||edits==null||projection==null||e.ownerField()==null||subject==null||!Manifest.LOCAL_ACCOUNT_OWNERS.contains(e.name())||!"local-account".equals(Manifest.PRINCIPAL_READ_ISSUERS.get(op.name())))
      throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    boolean create=op.kind().equals("create");
    if(!create&&!op.kind().equals("patchFields"))throw new IllegalStateException("Invalid projected operation");
    var declaredTags=Manifest.RESOURCE_TAGS.get(e.name());
    var tagPlan=create||declaredTags!=null&&edits.contains(declaredTags.name())?declaredTags:null;
    var names=create?e.fields().stream().filter(f->!serverTimestamp(e,f)).map(Manifest.Field::name).filter(n->!Set.of(e.identity(),a.field(),e.ownerField()).contains(n)).toList():edits.stream().filter(n->tagPlan==null||!n.equals(tagPlan.name())).toList();
    boolean hasTags=tagPlan!=null&&body!=null&&body.containsKey(tagPlan.name());
    var tags=new ArrayList<String>();
    if(tagPlan!=null&&body!=null&&body.containsKey(tagPlan.name())){
      Object raw=body.get(tagPlan.name());
      if(!(raw instanceof List<?> list)||list.size()>tagPlan.maximum())throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid resource tags");
      var seen=new java.util.HashSet<String>();
      for(Object v:list){if(!(v instanceof String t)||!Pattern.compile("[^ \\t\\r\\n\\f\\x0B]").matcher(t).find()||t.codePointCount(0,t.length())>tagPlan.maxLength()||t.indexOf(0)>=0||!seen.add(t))throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid resource tags");tags.add(t);}
      body=new LinkedHashMap<>(body);body.remove(tagPlan.name());
    }
    validate(e,body,false,Set.copyOf(names));
    if(!create&&body.isEmpty()&&!hasTags)throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"At least one editable field is required");
    String id;
    try{
      if(create){
        var enriched=new LinkedHashMap<String,Object>(body);
        String generatedId=java.util.UUID.randomUUID().toString();
        enriched.put(e.identity(),generatedId);
        enriched.put(a.field(),resourceAliasValue(body.get(a.source()),generatedId,a.digestPrefixMax()));
        enriched.put(e.ownerField(),subject);
        validate(e,enriched,true,e.fields().stream().map(Manifest.Field::name).collect(java.util.stream.Collectors.toSet()));
        var params=new MapSqlParameterSource();
        var cols=new ArrayList<String>();var binds=new ArrayList<String>();
        for(var f:e.fields())if(!serverTimestamp(e,f)){String p="v"+cols.size();cols.add(f.column());binds.add(":"+p);params.addValue(p,enriched.get(f.name()));}
        id=jdbc.queryForObject("INSERT INTO "+e.table()+" ("+String.join(",",cols)+") VALUES ("+String.join(",",binds)+") RETURNING "+e.identityColumn(),params,String.class);
        if(tagPlan!=null){
          for(String tag:new java.util.TreeSet<>(tags))jdbc.update("INSERT INTO "+tagPlan.catalog()+" (tag) VALUES (:tag) ON CONFLICT (tag) DO NOTHING",Map.of("tag",tag));
          for(int pos=0;pos<tags.size();pos++)jdbc.update("INSERT INTO "+tagPlan.link()+" (resource_id,tag,position) VALUES (:id,:tag,:pos)",Map.of("id",id,"tag",tags.get(pos),"pos",pos));
        }
      }else{
        if(key==null||key.isEmpty())throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        var params=new MapSqlParameterSource().addValue("key",key).addValue("owner",subject);
        var locked=jdbc.queryForList("SELECT "+e.identityColumn()+" AS resource_id,"+e.ownerColumn()+" AS resource_owner FROM "+e.table()+" WHERE "+a.column()+"=:key"+(a.forbiddenOwner()?"":" AND "+e.ownerColumn()+"=:owner")+" FOR UPDATE",params);
        if(locked.size()!=1)throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        if(!subject.equals(locked.get(0).get("resource_owner")))throw a.forbiddenOwner()?new OwnerRefusal():new ResponseStatusException(HttpStatus.NOT_FOUND);
        id=(String)locked.get(0).get("resource_id");params.addValue("id",id);
        boolean tagsChanged=false;
        if(hasTags){
          var before=jdbc.queryForList("SELECT tag FROM "+tagPlan.link()+" WHERE resource_id=:id ORDER BY position",Map.of("id",id),String.class);
          tagsChanged=!before.equals(tags);
          if(tagsChanged){
            for(String tag:new java.util.TreeSet<>(tags))jdbc.update("INSERT INTO "+tagPlan.catalog()+" (tag) VALUES (:tag) ON CONFLICT (tag) DO NOTHING",Map.of("tag",tag));
            jdbc.update("DELETE FROM "+tagPlan.link()+" WHERE resource_id=:id",Map.of("id",id));
            for(int pos=0;pos<tags.size();pos++)jdbc.update("INSERT INTO "+tagPlan.link()+" (resource_id,tag,position) VALUES (:id,:tag,:pos)",Map.of("id",id,"tag",tags.get(pos),"pos",pos));
          }
        }
        var assignments=new ArrayList<String>();
        for(String n:names)if(body.containsKey(n)){
          var f=e.fields().stream().filter(x->x.name().equals(n)).findFirst().orElseThrow();
          String p="v"+assignments.size();assignments.add(f.column()+"=:"+p);params.addValue(p,body.get(n));
        }
        if(body.containsKey(a.source())){assignments.add(a.column()+"=:slug");params.addValue("slug",resourceAliasValue(body.get(a.source()),id,a.digestPrefixMax()));}
        if(tagsChanged)assignments.add("pia_tag_revision=pia_tag_revision+1");
        if(!assignments.isEmpty()&&jdbc.update("UPDATE "+e.table()+" SET "+String.join(",",assignments)+" WHERE "+e.identityColumn()+"=:id AND "+e.ownerColumn()+"=:owner",params)!=1)throw new ResponseStatusException(HttpStatus.NOT_FOUND);
      }
    }catch(DataIntegrityViolationException ex){
      if(constraintSqlState(ex,"23505"))throw new ResponseStatusException(HttpStatus.CONFLICT,"Alias already exists",ex);
      if(constraintSqlState(ex,"23503")||constraintSqlState(ex,"23514")||constraintSqlState(ex,"23502"))throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Resource constraint violation",ex);
      throw ex;
    }
    var rows=jdbc.queryForList(projection,new MapSqlParameterSource().addValue("key",id).addValue("principal",subject));
    if(rows.size()!=1)throw new IllegalStateException("Missing mutation projection");
    return new tools.jackson.databind.json.JsonMapper().readValue((String)rows.get(0).get("result"),Map.class);
  }
  private Map<String,Object> create(Manifest.Entity e, Manifest.Op op, Map<String,Object> body,
      Authentication user,String ifMatch,boolean nested) {
    // GEN-2: a server-assigned identity is never accepted from the client.
    boolean assignedIdentity=Manifest.SERVER_IDENTITIES.contains(e.name());
    if(assignedIdentity&&body!=null&&body.containsKey(e.identity()))
      throw new InvalidInputField(e.identity(),"server_managed");
    var alias=Manifest.RESOURCE_ALIASES.get(e.name());
    if(alias!=null){
      if(body==null||body.containsKey(e.identity())||body.containsKey(alias.field()))throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Generated identity and alias are server-managed");
      body=new LinkedHashMap<>(body);
      body.put(e.identity(),java.util.UUID.randomUUID().toString());
      body.put(alias.field(),resourceSlug(body.get(alias.source())));
    }
    // A financial detail is immutable after its parent's atomic initial INSERT.
    // The nested header workflow is allowed; independent child POST is not.
    if(!nested&&Manifest.OPS.stream().anyMatch(x->x.createDetails()!=null&&
        e.name().equals(x.createDetails().childEntity())&&
        !x.createDetails().chargeAmountField().isEmpty()))
      throw new ResponseStatusException(HttpStatus.CONFLICT,"Exact charge rows are immutable");
    if(!nested&&body!=null)for(var b:Manifest.CREATE_INTEGER_BOUNDS.getOrDefault(op.name(),List.of())){
      if(!body.containsKey(b.field()))continue;
      Object value=body.get(b.field());
      if(!(value instanceof Integer n)||n<b.min()||n>b.max())
        throw new InvalidInputField(b.field(),value instanceof Integer?"out_of_range":"invalid_type");
    }
    // Nested DTO is validated against the declared child entity, not flattened into parent SQL.
    java.util.List<Map<String,Object>> details=null;
    Manifest.Entity detailEntity=null;
    Manifest.Op detailCreate=null;
    if(op.createDetails()!=null){
      var plan=op.createDetails();
      if(body==null||!(body.get(plan.rowsField()) instanceof java.util.List<?> inputRows)||
          inputRows.isEmpty()||inputRows.size()>plan.maxRows())
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Expected 1..20 detail rows");
      detailEntity=Manifest.ENTITIES.stream().filter(x->x.name().equals(plan.childEntity()))
          .findFirst().orElseThrow();
      detailCreate=Manifest.OPS.stream().filter(x->x.entity().equals(plan.childEntity())&&
          x.kind().equals("create")).findFirst().orElseThrow();
      details=new java.util.ArrayList<>();
      for(var raw:inputRows){
        if(!(raw instanceof Map<?,?> row)||row.keySet().stream().anyMatch(k->!(k instanceof String)))
          throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid detail row object");
        var entry=new java.util.LinkedHashMap<String,Object>();
        for(var pair:row.entrySet())entry.put((String)pair.getKey(),pair.getValue());
        if(entry.containsKey(plan.parentField()))
          throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Child parent FK is server-managed");
        entry.put(plan.parentField(),body.get(e.identity()));
        validate(detailEntity,entry,true,detailEntity.fields().stream()
          .filter(x->!x.computed()).map(Manifest.Field::name).collect(java.util.stream.Collectors.toSet()));
        details.add(entry);
      }
      body=new java.util.LinkedHashMap<>(body);
      body.remove(plan.rowsField());
      if(!plan.chargeAmountField().isEmpty()){
        if(body.containsKey(plan.chargeTotalField()))
          throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Client cannot supply charge total");
        BigDecimal total=BigDecimal.ZERO;
        for(var detail:details)
          total=total.add(new BigDecimal((String)detail.get(plan.chargeAmountField())));
        // The parent exact-decimal constraints validate the summed total
        // before any INSERT; child rows were validated above.
        body.put(plan.chargeTotalField(),total.toPlainString());
      }
    }
    String subject=user==null?null:user.getName();
    if(e.ownerField()!=null){
      if(body==null||body.containsKey(e.ownerField()))
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Owner field cannot be supplied");
      body=new java.util.LinkedHashMap<>(body);
      body.put(e.ownerField(),subject);
    }
    // Bind the server-managed opening/available values *before* generic
    // required-field validation, while rejecting all client-supplied copies.
    var derivedLedger=Manifest.EXACT_RECONCILIATIONS.values().stream()
      .filter(x -> e.name().equals(x.parentEntity())).findFirst().orElse(null);
    if(derivedLedger!=null&&derivedLedger.serverOnly()){
      if(body==null||body.containsKey(derivedLedger.openingField())||
          body.containsKey(derivedLedger.availableField()))
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Server-managed balance cannot be supplied");
      body=new java.util.LinkedHashMap<>(body);
      // Temporary typed zero only for the first exact-decimal input validation.
      // The actual total is computed after every source has passed validation.
      body.put(derivedLedger.openingField(),"0");
      body.put(derivedLedger.availableField(),"0");
    }
    if(body==null)
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Missing create body");
    for(var field:e.fields())if(field.fixedInitial()&&body.containsKey(field.name()))
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Server-owned fixed field cannot be supplied");
    Set<String> fields = e.fields().stream().filter(f -> !f.computed()&&!serverTimestamp(e,f)).map(Manifest.Field::name).collect(java.util.stream.Collectors.toSet());
    var derivedReference=Manifest.DERIVED_REFERENCES.get(e.name());
    if(derivedReference!=null){
      if(user==null||user.getAuthorities().stream().noneMatch(a->a.getAuthority().equals(derivedReference.readCapability())))
        throw new ResponseStatusException(HttpStatus.FORBIDDEN,"Reference read capability required");
      if(!body.containsKey(derivedReference.key())||derivedReference.fields().stream().anyMatch(body::containsKey))
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Server-derived reference attributes cannot be supplied");
      var clientFields=new java.util.HashSet<>(fields);clientFields.removeAll(derivedReference.fields());
      validate(e,body,false,clientFields);
      var related=jdbc.queryForList("SELECT "+String.join(",",derivedReference.columns())+
        " FROM "+derivedReference.table()+" WHERE "+derivedReference.identity()+"=:key",Map.of("key",body.get(derivedReference.key())));
      if(related.size()!=1)throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Referenced resource unavailable");
      body=new java.util.LinkedHashMap<>(body);
      for(int i=0;i<derivedReference.fields().size();i++)body.put(derivedReference.fields().get(i),related.get(0).get(derivedReference.columns().get(i)));
    }
    validate(e, body, true, fields);
    // GEN-2: declared defaults fill absent properties only (explicit null is validated above).
    for(var f:e.fields()){
      Object declared=Manifest.FIELD_DEFAULTS.get(e.name()+"."+f.name());
      if(declared!=null&&!body.containsKey(f.name())){body=new java.util.LinkedHashMap<>(body);body.put(f.name(),declared);}
    }
    if(derivedLedger!=null&&derivedLedger.serverOnly()){
      BigDecimal total=BigDecimal.ZERO;
      for(String source:derivedLedger.chargeSources())
        total=total.add(new BigDecimal((String)body.get(source)));
      String calculated=total.toPlainString();
      body.put(derivedLedger.openingField(),calculated);
      body.put(derivedLedger.availableField(),calculated);
      // Runtime bounds apply to the SUM, not just its individually valid terms.
      validate(e,body,true,fields);
    }
    if(op.moveBatch()!=null){
      // No client may impersonate a reversed or posted ledger entry.
      var state=Manifest.OPS.stream().filter(x->x.entity().equals(e.name())&&x.reverseBatch()!=null)
          .map(Manifest.Op::field).findFirst().orElse(null);
      if(state!=null&&body.containsKey(state))
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Batch lifecycle state is server-managed");
    }
    if(op.moveUnits()!=null){
      // Check the ORIGINAL client payload, before the server injects @initial fields.
      var state=Manifest.OPS.stream().filter(x->x.entity().equals(e.name())&&x.reverseUnits()!=null)
          .map(Manifest.Op::field).findFirst().orElse(null);
      if(state!=null&&body.containsKey(state))
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Initial transfer state is server-managed");
    }
    body = new java.util.LinkedHashMap<>(body);
    for (var f : e.fields()) if (f.initial()!=null && !body.containsKey(f.name()))
      body.put(f.name(),f.initial());
    // Bind opening-balance integrity to the declaring parent entity, never coincidental field names.
    var reconciliation=Manifest.EXACT_RECONCILIATIONS.values().stream()
      .filter(x -> e.name().equals(x.parentEntity())).findFirst().orElse(null);
    if(reconciliation!=null){
      BigDecimal opening=new BigDecimal((String)body.get(reconciliation.openingField()));
      BigDecimal available=new BigDecimal((String)body.get(reconciliation.availableField()));
      if(opening.compareTo(available)!=0)
        throw new InvalidInputField(reconciliation.availableField(),"invalid_comparison");
      if(!reconciliation.chargeSources().isEmpty()){
        BigDecimal total=BigDecimal.ZERO;
        for(String source:reconciliation.chargeSources())
          total=total.add(new BigDecimal((String)body.get(source)));
        if(opening.compareTo(total)!=0)
          throw new InvalidInputField(reconciliation.openingField(),"invalid_comparison");
        // Persist the canonical multi-charge amount, never client duplicates.
        body.put(reconciliation.openingField(),total.toPlainString());
        body.put(reconciliation.availableField(),total.toPlainString());
      }
    }
    if(op.moveBatch()!=null){
      var batch=op.moveBatch();
      var deltas=new java.util.TreeMap<String,Long>();
      for(var leg:batch.legs()){
        Object src=body.get(leg.sourceField()),dst=body.get(leg.targetField()),
            raw=body.get(leg.quantityField());
        if(!(src instanceof String from)||!(dst instanceof String to)||
           !(raw instanceof Integer amount)||amount<1||from.equals(to))
          throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid multi-leg transfer");
        deltas.merge(from,-(long)amount,Long::sum);
        deltas.merge(to,(long)amount,Long::sum);
      }
      var ids=new java.util.ArrayList<String>(deltas.keySet());
      // Always lock ALL involved rows in stable order before writing any of them.
      var locked=jdbc.queryForList("SELECT "+batch.stockKeyColumn()+" FROM "+
          batch.stockTable()+" WHERE "+batch.stockKeyColumn()+
          " IN (:ids) ORDER BY "+batch.stockKeyColumn()+" FOR UPDATE",
          Map.of("ids",ids),String.class);
      if(locked.size()!=ids.size())
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"One or more transfer accounts do not exist");
      for(var entry:deltas.entrySet()){
        long delta=entry.getValue();
        if(delta==0L)continue;
        long minimum=delta<0?-delta:0L;
        long maximum=delta>0?batch.maxBalance()-delta:batch.maxBalance();
        if(minimum>batch.maxBalance()||maximum<0)
          throw new ResponseStatusException(HttpStatus.CONFLICT,"Multi-leg balance limit exceeded");
        int changed=jdbc.update("UPDATE "+batch.stockTable()+" SET "+
          batch.availableColumn()+"="+batch.availableColumn()+"+:delta WHERE "+
          batch.stockKeyColumn()+"=:id AND "+batch.availableColumn()+">=:minimum AND "+
          batch.availableColumn()+"<=:maximum",
          new MapSqlParameterSource().addValue("id",entry.getKey())
            .addValue("delta",delta).addValue("minimum",minimum).addValue("maximum",maximum));
        if(changed!=1)
          throw new ResponseStatusException(HttpStatus.CONFLICT,"Multi-leg balance outside allowed range");
      }
    }
    // B8: both parent rows lock in canonical public-key order to avoid reverse-direction
    // transfer deadlocks. The same dispatch() transaction also inserts the journal row.
    if(op.moveUnits()!=null){
      var movement=op.moveUnits();
      Object fromRaw=body.get(movement.sourceField());
      Object toRaw=body.get(movement.targetField());
      Object quantityRaw=body.get(movement.amountField());
      if(!(fromRaw instanceof String from)||!(toRaw instanceof String to)||
          !(quantityRaw instanceof Integer units)||units<1||from.equals(to))
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid stock transfer");
      var lockParams=Map.of("source",from,"target",to);
      var locked=jdbc.queryForList("SELECT "+movement.stockKeyColumn()+
          " FROM "+movement.stockTable()+" WHERE "+movement.stockKeyColumn()+
          " IN (:source,:target) ORDER BY "+movement.stockKeyColumn()+" FOR UPDATE",
          lockParams,String.class);
      if(locked.size()!=2)
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Transfer stock item missing");
      var mutation=new MapSqlParameterSource().addValue("from",from)
          .addValue("target",to).addValue("units",units)
          .addValue("maxAfter",movement.maxBalance()-units);
      int debited=jdbc.update("UPDATE "+movement.stockTable()+" SET "+
          movement.availableColumn()+"="+movement.availableColumn()+"-:units WHERE "+
          movement.stockKeyColumn()+"=:from AND "+movement.availableColumn()+">=:units",mutation);
      if(debited!=1)
        throw new ResponseStatusException(HttpStatus.CONFLICT,"Insufficient transferable units");
      int credited=jdbc.update("UPDATE "+movement.stockTable()+" SET "+
          movement.availableColumn()+"="+movement.availableColumn()+"+:units WHERE "+
          movement.stockKeyColumn()+"=:target AND "+movement.availableColumn()+"<=:maxAfter",mutation);
      if(credited!=1)
        throw new ResponseStatusException(HttpStatus.CONFLICT,"Destination capacity exceeded");
    }
    // dispatch() is @Transactional: failure inserting the child rolls back this debit.
    if (op.reserve()!=null) {
      var reserve=op.reserve();
      String stock=(String)body.get(reserve.referenceField());
      Integer amount=(Integer)body.get(reserve.amountField());
      if (stock==null || amount==null || amount < 1)
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid reservation");
      int debited=jdbc.update("UPDATE "+reserve.stockTable()+" SET "+
          reserve.availableColumn()+"="+reserve.availableColumn()+"-:amount WHERE "+
          reserve.stockKeyColumn()+"=:stock AND "+reserve.availableColumn()+">=:amount",
          Map.of("stock",stock,"amount",amount));
      if (debited==0) {
        Number exists=jdbc.queryForObject("SELECT COUNT(*) FROM "+reserve.stockTable()+
            " WHERE "+reserve.stockKeyColumn()+"=:stock",
            Map.of("stock",stock),Number.class);
        if (exists==null || exists.intValue()==0)
          throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Stock item does not exist");
        throw new ResponseStatusException(HttpStatus.CONFLICT,"Insufficient availability");
      }
    }
    if(op.exactDebit()!=null){
      var debit=op.exactDebit();
      Object id=body.get(debit.referenceField()),raw=body.get(debit.amountField());
      if(!(id instanceof String key)||!(raw instanceof String wire))
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid exact debit input");
      BigDecimal amount=new BigDecimal(wire);
      if(amount.signum()<=0)throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Nonpositive debit");
      requireConsistentExactLedger(debit.balanceTable(),debit.balanceKey(),key);
      int changed=jdbc.update("UPDATE "+debit.balanceTable()+" SET "+
          debit.balanceColumn()+"="+debit.balanceColumn()+"-:amount WHERE "+
          debit.balanceKey()+"=:key AND "+debit.balanceColumn()+">=:amount",
          Map.of("key",key,"amount",amount));
      if(changed==0){
        Number found=jdbc.queryForObject("SELECT COUNT(*) FROM "+debit.balanceTable()+
            " WHERE "+debit.balanceKey()+"=:key",Map.of("key",key),Number.class);
        throw new ResponseStatusException(found!=null&&found.intValue()>0?
            HttpStatus.CONFLICT:HttpStatus.BAD_REQUEST,"Missing or insufficient exact balance");
      }
    }
    // B17 foundation: even legacy single-line POSTs must respect the document's
    // declared bounded collection. Lock the header inside dispatch()'s transaction
    // before counting so concurrent appends cannot both claim the last slot.
    var boundedCreator=Manifest.OPS.stream()
      .filter(x->x.createDetails()!=null && x.createDetails().childEntity().equals(e.name()))
      .findFirst().orElse(null);
    Manifest.Entity versionedParent=null;
    String versionedParentId=null;
    if(boundedCreator!=null){
      // A child-write permission alone must never authorize mutating a header.
      if(user==null||user.getAuthorities().stream().noneMatch(
          a->a.getAuthority().equals(boundedCreator.capability())))
        throw new ResponseStatusException(HttpStatus.FORBIDDEN,"Parent write permission required");
      var bound=boundedCreator.createDetails();
      var parent=Manifest.ENTITIES.stream().filter(x->x.name().equals(boundedCreator.entity()))
        .findFirst().orElseThrow();
      Object raw=body.get(bound.parentField());
      if(!(raw instanceof String parentId)||parentId.isBlank())
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid detail parent");
      var locked=jdbc.queryForList("SELECT "+parent.identityColumn()+" FROM "+parent.table()+
        " WHERE "+parent.identityColumn()+"=:id FOR UPDATE",Map.of("id",parentId),String.class);
      if(locked.size()!=1)
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Detail parent not found");
      if(bound.versioned()&&!nested){
        assertDocumentVersion(parent,parentId,ifMatch);
        versionedParent=parent;
        versionedParentId=parentId;
      }
      String fk=e.fields().stream().filter(f->f.name().equals(bound.parentField()))
        .findFirst().orElseThrow().column();
      Number used=jdbc.queryForObject("SELECT COUNT(*) FROM "+e.table()+
        " WHERE "+fk+"=:id",Map.of("id",parentId),Long.class);
      if(used==null||used.longValue()>=bound.maxRows())
        throw new ResponseStatusException(HttpStatus.CONFLICT,"Document detail limit reached");
    }
    var params = new MapSqlParameterSource();
    java.util.function.Predicate<Manifest.Field> persisted=f->!f.computed()&&!serverTimestamp(e,f)&&!(assignedIdentity&&f.name().equals(e.identity()))&&link(f)==null;
    // GEN-6: naming reference-list targets needs their grants (403 before any write).
    final Map<String,Object> input=body;
    var links=e.fields().stream().filter(f->link(f)!=null&&input!=null&&input.containsKey(f.name())).toList();
    linkAuthority(links,user);
    for (var f : e.fields()) if (persisted.test(f)) params.addValue(f.name(), sqlValue(f, body.get(f.name())));
    String names = e.fields().stream().filter(persisted).map(Manifest.Field::column).reduce((a,b)->a+","+b).orElseThrow();
    String values = e.fields().stream().filter(persisted).map(f -> ":" + f.name()).reduce((a,b)->a+","+b).orElseThrow();
    String tenant=currentTenant(e);
    if(tenant!=null){
      // The tenant key is not in TypeSpec, body or API DTO.
      params.addValue("verifiedTenant",tenant);
      names+=",protocolia_tenant_id";
      values+=",:verifiedTenant";
    }
    var relation=e.ownerRelation();
    if(relation!=null){
      if(user.getAuthorities().stream().noneMatch(a->a.getAuthority().equals(relation.parentReadCapability())))
        throw new ResponseStatusException(HttpStatus.FORBIDDEN,"Parent read permission required");
      params.addValue("parentKey",body.get(relation.field())).addValue("authenticatedOwner",subject);
    }
    String insert="INSERT INTO "+e.table()+" ("+names+") "+
      (relation==null?"VALUES ("+values+")":"SELECT "+values+" WHERE EXISTS (SELECT 1 FROM "+
        relation.parentTable()+" WHERE "+relation.parentKey()+"=:parentKey AND "+
        relation.parentOwnerColumn()+"=:authenticatedOwner)");
    Integer assignedId=null;
    try {
      int changed;
      if(assignedIdentity){
        var ids=jdbc.queryForList(insert+" RETURNING "+e.identityColumn(),params,Integer.class);
        changed=ids.size();
        if(changed==1)assignedId=ids.get(0);
      }else changed=jdbc.update(insert,params);
      if(relation!=null&&changed==0)
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Referenced resource unavailable");
    } catch (DataIntegrityViolationException ex) {
      if (constraintSqlState(ex,"23503"))
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Referenced resource does not exist",ex);
      if (constraintSqlState(ex,"23505")){
        var issue=accountUniqueIssue(e,op,ex);if(issue!=null)throw issue;
        throw new ResponseStatusException(HttpStatus.CONFLICT,"Duplicate unique value");
      }
      if (constraintSqlState(ex,"23P01"))
        throw new ResponseStatusException(HttpStatus.CONFLICT,"Overlapping interval");
      if (constraintSqlState(ex,"PZ409"))
        throw new ResponseStatusException(HttpStatus.CONFLICT,"Cardinality limit reached");
      if (constraintSqlState(ex,"23502") || constraintSqlState(ex,"23514"))
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Database constraint violation");
      throw ex;
    } catch (DataAccessException ex) {
      if (constraintSqlState(ex,"PZ409"))
        throw new ResponseStatusException(HttpStatus.CONFLICT,"Cardinality limit reached");
      throw ex;
    }
    // GEN-6: the row and its reference-list links (and created targets) commit together.
    if(!links.isEmpty())writeLinks(links,assignedIdentity?assignedId:body.get(e.identity()),body,false,user);
    if(details!=null)for(var detail:details)create(detailEntity,detailCreate,detail,user,null,true);
    if(versionedParent!=null)incrementDocumentVersion(versionedParent,versionedParentId);
    if(assignedIdentity&&assignedId==null)throw new IllegalStateException("Server identity was not assigned");
    return row(e, assignedIdentity?String.valueOf(assignedId):(String) body.get(e.identity()),subject);
  }

  private Map<String,Object> page(Manifest.Entity e, Map<String,String> query, Manifest.Op op, String subject,boolean reviewer,Authentication access) {
    if (!query.keySet().stream().allMatch(k -> k.equals("limit") || k.equals("offset")))
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    int limit, offset;
    try {
      limit = Integer.parseInt(query.getOrDefault("limit", String.valueOf(op.limitDefault())));
      offset = Integer.parseInt(query.getOrDefault("offset", String.valueOf(op.offsetDefault())));
    } catch (NumberFormatException ex) { throw new ResponseStatusException(HttpStatus.BAD_REQUEST); }
    if (limit < op.limitMin() || limit > op.limitMax() || offset < 0 || offset > op.offsetMax())
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    var args=new MapSqlParameterSource().addValue("limit",limit).addValue("offset",offset);
    if(privateOwner(e)){
      if(subject==null)throw new ResponseStatusException(HttpStatus.FORBIDDEN);
      args.addValue("owner",subject);
    }
    String tenant=currentTenant(e);
    if(tenant!=null)args.addValue("tenant",tenant);
    String predicate=(!privateOwner(e)?"":" WHERE "+visibility(e,reviewer))+
      (tenant==null?"":(!privateOwner(e)?" WHERE ":" AND ")+scopeColumn(e)+"=:tenant");
    // F2: the page and its total count only rows the caller may read.
    if(access!=null)predicate+=(predicate.isEmpty()?" WHERE ":" AND ")+sharedReadPredicate(e,args,access);
    String read=Manifest.CONTEXTUAL_READS.get(e.name());
    if(read!=null){
      if(subject==null||tenant==null)throw new ResponseStatusException(HttpStatus.FORBIDDEN);
      args.addValue("subject",subject);
      predicate+=" AND public."+read+"(:tenant,:subject,"+e.identityColumn()+")";
      String identity="\""+e.identity()+"\"";
      var rows=jdbc.queryForList("WITH visible AS MATERIALIZED ("+selectSql(e)+predicate+"), page AS (SELECT * FROM visible ORDER BY "+identity+" LIMIT :limit OFFSET :offset) SELECT page.*,totals._pia_total FROM (SELECT count(*)::integer AS _pia_total FROM visible) totals LEFT JOIN page ON TRUE ORDER BY page."+identity,args);
      Number total=(Number)rows.get(0).get("_pia_total");
      List<Map<String,Object>> visibleItems=new java.util.ArrayList<>();
      for(var r:rows)if(r.get(e.identity())!=null){r.remove("_pia_total");visibleItems.add(serialized(r,e));}
      return Map.of("items",visibleItems,"total",total.intValue(),"limit",limit,"offset",offset);
    }
    // GEN-3: one statement snapshot, so the total always describes the rows
    // read; the order is the unique identity, so pages never overlap.
    String selected=selectSql(e),from=" FROM "+e.table();
    if(!selected.endsWith(from))throw new IllegalStateException("Unexpected generated projection");
    var rows=jdbc.queryForList("WITH page AS ("+selected.substring(0,selected.length()-from.length())+",row_number() OVER (ORDER BY "+e.identityColumn()+") AS _pia_pos"+from+predicate+
      " ORDER BY "+e.identityColumn()+" LIMIT :limit OFFSET :offset) SELECT page.*,totals._pia_total FROM (SELECT count(*)::integer AS _pia_total"+from+predicate+") totals LEFT JOIN page ON TRUE ORDER BY page._pia_pos",args);
    Number total=(Number)rows.get(0).get("_pia_total");
    List<Map<String,Object>> items=new java.util.ArrayList<>();
    for(var r:rows)if(r.get("_pia_pos")!=null){r.remove("_pia_total");r.remove("_pia_pos");items.add(serialized(r,e));}
    return Map.of("items", items, "total", total.intValue(), "limit", limit, "offset", offset);
  }

  // GEN-4: a parent or link key from the path, bounded like the field it names (400 otherwise).
  private static Object pathKey(String raw,String name,String type,Integer minLength,Integer maxLength,Integer min,Integer max,String pattern){
    if(raw==null)throw new InvalidInputField(name,"invalid_type");
    if(type.equals("int32")){
      if(!raw.matches("^(0|-?[1-9][0-9]{0,9})$"))throw new InvalidInputField(name,"invalid_type");
      long v=Long.parseLong(raw);
      if(v<Integer.MIN_VALUE||v>Integer.MAX_VALUE||min!=null&&v<min||max!=null&&v>max)throw new InvalidInputField(name,"out_of_range");
      return Integer.valueOf((int)v);
    }
    if(!type.equals("string"))throw new IllegalStateException("Invalid generated path key");
    if(raw.isBlank()||minLength!=null&&raw.length()<minLength||maxLength!=null&&raw.length()>maxLength||pattern!=null&&!Pattern.matches(pattern,raw))
      throw new InvalidInputField(name,"invalid_format");
    return raw;
  }
  private static boolean foreignKeyViolation(Throwable error,String constraint){
    for(Throwable cause=error;cause!=null;cause=cause.getCause())
      if(cause instanceof org.postgresql.util.PSQLException pg&&"23503".equals(pg.getSQLState())&&pg.getServerErrorMessage()!=null&&
         constraint.equals(pg.getServerErrorMessage().getConstraint()))return true;
    return false;
  }
  private Object queryScalar(Manifest.QueryFilter filter,String type,String value){
    if(type.equals("string")){
      if(value==null||value.isBlank()||
         (filter.minLength()!=null&&value.length()<filter.minLength())||
         (filter.maxLength()!=null&&value.length()>filter.maxLength())||
         (filter.pattern()!=null&&!Pattern.matches(filter.pattern(),value))||
         (filter.choices()!=null&&!"ILIKE".equals(filter.comparator())&&!filter.choices().contains(value)))
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid text filter");
      return value;
    }else if(type.equals("int32")){
      try {
        int number=Integer.parseInt(value);
        if((filter.min()!=null&&number<filter.min())||
           (filter.max()!=null&&number>filter.max()))
          throw new NumberFormatException();
        return number;
      }catch(NumberFormatException ex){
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid integer filter");
      }
    }else if(type.equals("utcDateTime")){
      try {return OffsetDateTime.parse(value);}
      catch(RuntimeException ex){
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid timestamp filter");
      }
    }else if(type.equals("boolean")){
      if(!"true".equals(value)&&!"false".equals(value))
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid boolean filter");
      return Boolean.parseBoolean(value);
    }
    throw new IllegalStateException("Unsupported declared filter");
  }
  private Map<String,Object> queryPage(Manifest.Entity entity,Map<String,String> query,Manifest.Op operation,String pathValue,Authentication user) {
    Manifest.QuerySpec plan=Manifest.QUERIES.get(operation.name());
    if(plan==null)throw new IllegalStateException("Unresolved generated query");
    // GEN-4: the parent or linked row named on the path must exist (404); its identity scopes the rows.
    Object scoped=null;
    if(plan.scope()!=null){
      var s=plan.scope();
      Object key=pathKey(pathValue,s.name(),s.type(),s.minLength(),s.maxLength(),s.min(),s.max(),s.pattern());
      var found=jdbc.queryForList(s.resolve(),new MapSqlParameterSource().addValue("parent",key));
      if(found.size()!=1)throw new ResponseStatusException(HttpStatus.NOT_FOUND);
      scoped=found.get(0).get("k");
    }
    var allowed=new java.util.HashSet<String>();
    allowed.add("limit");allowed.add("offset");
    for(var f:plan.filters())allowed.add(f.name());
    if(plan.sortable()!=null)allowed.add(plan.sortable().name());
    if(!allowed.containsAll(query.keySet()))
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Unknown filter");
    int limit,offset;
    try {
      limit=Integer.parseInt(query.getOrDefault("limit",String.valueOf(operation.limitDefault())));
      offset=Integer.parseInt(query.getOrDefault("offset",String.valueOf(operation.offsetDefault())));
    } catch(NumberFormatException ex) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid pagination");
    }
    if(limit<operation.limitMin()||limit>operation.limitMax()||offset<0||offset>operation.offsetMax())
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Page out of bounds");
    var args=new MapSqlParameterSource().addValue("limit",limit).addValue("offset",offset);
    var where=new StringBuilder(" WHERE TRUE");
    if(plan.scope()!=null){args.addValue("pia_scope",scoped);where.append(" AND ").append(plan.scope().predicate().replace("?",":pia_scope"));}
    // F2: under shared access, only rows the caller may read are paged and counted.
    if(plan.access()!=null){
      var shared=Manifest.SHARED_ACCESS.get(entity.name());
      if(shared==null||!plan.access().function().equals(shared.function())||!shared.function().matches("[a-z_][a-z0-9_]{0,62}"))
        throw new IllegalStateException("Shared access plan mismatch");
      if(user==null||!user.isAuthenticated())throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
      args.addValue("accessSubject",user.getName()).addValue("accessBypass",shared.override()!=null&&granted(user,shared.override()));
      where.append(" AND ").append(shared.function()).append("(:accessSubject,:accessBypass,").append(plan.access().column()).append(") >= ").append(READ_LEVEL.get());
    }
    var lower=new java.util.HashMap<String,Comparable>();
    var upper=new java.util.HashMap<String,Comparable>();
    // F2: filters of a group are alternatives (OR); groups and the rest all apply (AND).
    var groups=new java.util.LinkedHashMap<String,List<String>>();
    for(var filter:plan.filters()){
      // F4: an absent filter with a declared default takes it.
      if(!query.containsKey(filter.name())&&filter.fallback()==null)continue;
      String value=query.containsKey(filter.name())?query.get(filter.name()):filter.fallback();
      String condition;
      if(filter.predicate()!=null){
        args.addValue(filter.name(),queryScalar(filter,filter.type(),value));
        condition=filter.predicate().replace("?",":"+filter.name());
      }else if(filter.comparator().equals("ISNULL")){
        condition=filter.expression()+((Boolean)queryScalar(filter,"boolean",value)?" IS NULL":" IS NOT NULL");
      }else if(filter.comparator().equals("IN")){
        String[] items=value==null?new String[0]:value.split(",",-1);
        if(items.length==0||items.length>20)
          throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid list filter");
        var seen=new java.util.HashSet<String>();
        var parsed=new java.util.ArrayList<Object>();
        for(String item:items){
          if(!seen.add(item))throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid list filter");
          parsed.add(queryScalar(filter,filter.type(),item));
        }
        args.addValue(filter.name(),parsed);
        condition=filter.expression()+" IN (:"+filter.name()+")";
      }else{
        Object parsed=queryScalar(filter,filter.type(),value);
        if(filter.group()==null){
          if(filter.comparator().equals(">="))lower.put(filter.expression(),(Comparable)parsed);
          if(filter.comparator().equals("<="))upper.put(filter.expression(),(Comparable)parsed);
        }
        // Only allowlisted columns can be searched; wildcard input stays literal.
        if(filter.comparator().equals("ILIKE"))
          parsed="%"+value.replace("!","!!").replace("%","!%").replace("_","!_")+"%";
        args.addValue(filter.name(),parsed);
        condition=filter.expression()+" "+filter.comparator()+" :"+filter.name()+
          (filter.comparator().equals("ILIKE")?" ESCAPE '!'":"");
      }
      if(filter.group()!=null)groups.computeIfAbsent(filter.group(),k->new java.util.ArrayList<>()).add(condition);
      else where.append(" AND ").append(condition);
    }
    for(var conditions:groups.values())where.append(" AND (").append(String.join(" OR ",conditions)).append(")");
    for(var key:lower.keySet()){
      if(upper.containsKey(key)&&lower.get(key).compareTo(upper.get(key))>0)
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Inverted query range");
    }
    // F2: a caller-chosen order among declared fields, the identity last.
    String order=plan.order();
    if(plan.sortable()!=null&&query.containsKey(plan.sortable().name())){
      String raw=query.get(plan.sortable().name());
      String[] keys=raw==null?new String[0]:raw.split(",",-1);
      var seen=new java.util.HashSet<String>();
      var parts=new java.util.ArrayList<String>();
      for(String key:keys){
        String name=key.startsWith("-")?key.substring(1):key;
        if(!plan.sortable().fields().containsKey(name)||!seen.add(name))
          throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid sort");
        parts.add(plan.sortable().fields().get(name)+(key.startsWith("-")?" DESC":" ASC")+" NULLS LAST");
      }
      if(parts.isEmpty()||parts.size()>plan.sortable().max())
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid sort");
      order=" ORDER BY "+String.join(",",parts)+","+plan.sortable().tie();
    }
    String source=plan.source()+where;
    var rows=jdbc.queryForList("WITH page AS ("+plan.projection()+",row_number() OVER ("+
      order+") AS _pia_pos"+source+order+" LIMIT :limit OFFSET :offset) "+
      "SELECT page.*,counts._pia_total FROM (SELECT count(*)::integer AS _pia_total"+
      source+") counts LEFT JOIN page ON TRUE ORDER BY page._pia_pos",args);
    Number total=(Number)rows.get(0).get("_pia_total");
    List<Map<String,Object>> items=new java.util.ArrayList<>();
    for(var row:rows)if(row.remove("_pia_pos")!=null){
      row.remove("_pia_total");items.add(serialized(row,entity));
    }
    return Map.of("items",items,"total",total.intValue(),"limit",limit,"offset",offset);
  }

  private Map<String,Object> auditPage(Manifest.Entity e,String key,Map<String,String> query,Manifest.Op op) {
    if(key==null||!query.keySet().stream().allMatch(k -> k.equals("limit") || k.equals("offset")))
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    int limit,offset;
    try{
      limit=Integer.parseInt(query.getOrDefault("limit",String.valueOf(op.limitDefault())));
      offset=Integer.parseInt(query.getOrDefault("offset",String.valueOf(op.offsetDefault())));
    }catch(NumberFormatException ex){throw new ResponseStatusException(HttpStatus.BAD_REQUEST);}
    if(limit<op.limitMin()||limit>op.limitMax()||offset<0||offset>op.offsetMax())
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    row(e,key); // Preserve resource 404 after capability enforcement; do not disclose other resources.
    String where=" WHERE entity_name=:entity AND resource_id=:key";
    var args=new MapSqlParameterSource().addValue("entity",e.name()).addValue("key",key)
        .addValue("limit",limit).addValue("offset",offset);
    String projection="SELECT id::text AS \"id\", actor, entity_name AS \"entityName\", "+
        "resource_id AS \"resourceId\", operation_name AS \"operationName\", "+
        "field_name AS \"fieldName\", before_value AS \"beforeValue\", "+
        "after_value AS \"afterValue\", "+
        "to_char(occurred_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') || 'T' || "+
        "to_char(occurred_at AT TIME ZONE 'UTC', 'HH24:MI:SS.MS') || 'Z' AS \"occurredAt\" "+
        "FROM protocolia_audit_event";
    var rows=jdbc.queryForList(projection+where+" ORDER BY id DESC LIMIT :limit OFFSET :offset",args);
    Number total=jdbc.queryForObject("SELECT COUNT(*) FROM protocolia_audit_event"+where,args,Number.class);
    return Map.of("items",rows,"total",total.intValue(),"limit",limit,"offset",offset);
  }

  // All compound-key columns change in ONE statement. PostgreSQL's UNIQUE constraint
  // arbitrates races; a conflict rolls back the entire update transaction.
  private Map<String,Object> patchTogether(Manifest.Entity e, Manifest.Op op,
      String id, Map<String,Object> body, String subject) {
    String[] keys=op.input().split(",",-1);
    if(keys.length<2||keys.length>4||
       java.util.Arrays.stream(keys).distinct().count()!=keys.length||
       body==null||body.size()!=keys.length||
       !body.keySet().containsAll(java.util.Arrays.asList(keys)))
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Expected all compound key fields");
    validate(e,body,false,Set.copyOf(java.util.Arrays.asList(keys)));
    if(e.ownerField()!=null && subject==null)
      throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    var args=new MapSqlParameterSource().addValue("id",id);
    var assignments=new ArrayList<String>();
    for(int i=0;i<keys.length;i++){
      String fieldName=keys[i];
      var field=e.fields().stream().filter(x->x.name().equals(fieldName)).findFirst().orElseThrow();
      String param="value"+i;
      assignments.add(field.column()+"=:"+param);
      args.addValue(param,body.get(fieldName));
    }
    String ownerGuard=e.ownerField()==null?"":" AND "+e.ownerColumn()+"=:owner";
    if(e.ownerField()!=null)args.addValue("owner",subject);
    int changed;
    try{
      changed=jdbc.update("UPDATE "+e.table()+" SET "+
        String.join(",",assignments)+" WHERE "+e.identityColumn()+"=:id"+ownerGuard,args);
    }catch(DataIntegrityViolationException ex){
      if(constraintSqlState(ex,"23505"))
        throw new ResponseStatusException(HttpStatus.CONFLICT,"Duplicate business combination",ex);
      if(constraintSqlState(ex,"23514")||constraintSqlState(ex,"23502"))
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Constraint violation",ex);
      throw ex;
    }
    if(changed==0)throw new ResponseStatusException(HttpStatus.NOT_FOUND);
    return row(e,id,subject);
  }

  private static boolean granted(Authentication user,String capability){
    return user!=null&&user.getAuthorities().stream().anyMatch(a->a.getAuthority().equals(capability));
  }
  // GEN-6: structured values. A value is checked whole before any SQL; the
  // first issue names its path (contact.address.city, tags[2]).
  private static final java.util.concurrent.ConcurrentHashMap<String,Map<String,Object>> VALUE_SPECS=new java.util.concurrent.ConcurrentHashMap<>();
  @SuppressWarnings("unchecked")
  private static Map<String,Object> valueSpec(Manifest.Field f){
    if(f.value()==null)return null;
    return VALUE_SPECS.computeIfAbsent(f.value(),json->(Map<String,Object>)new tools.jackson.databind.ObjectMapper().readValue(json,Map.class));
  }
  @SuppressWarnings("unchecked")
  private static Map<String,Object> link(Manifest.Field f){
    var v=valueSpec(f);
    return v==null?null:(Map<String,Object>)v.get("link");
  }
  private static int intOf(Object v,int fallback){return v instanceof Number n?n.intValue():fallback;}
  @SuppressWarnings("unchecked")
  private static String valueScalarIssue(Map<String,Object> v,Object value){
    String type=(String)v.get("type");
    if(type.equals("boolean"))return value instanceof Boolean?null:"invalid_type";
    if(type.equals("int32")){
      if(value instanceof Long||value instanceof java.math.BigInteger)return "out_of_range";
      if(!(value instanceof Integer n))return "invalid_type";
      return (v.get("min")!=null&&n<intOf(v.get("min"),0))||(v.get("max")!=null&&n>intOf(v.get("max"),0))?"out_of_range":null;
    }
    if(!(value instanceof String s))return "invalid_type";
    var choices=(List<Map<String,Object>>)v.get("choices");
    if(choices!=null&&!choices.isEmpty())return choices.stream().anyMatch(c->s.equals(c.get("value")))?null:"invalid_choice";
    String pattern=(String)v.get("pattern");
    return !s.isBlank()&&s.length()>=intOf(v.get("minLength"),0)&&s.length()<=intOf(v.get("maxLength"),255)&&
      (pattern==null||Pattern.matches(pattern,s))?null:"invalid_format";
  }
  @SuppressWarnings("unchecked")
  private static String[] valueShapeIssue(List<Map<String,Object>> shape,Object value,String path){
    if(!(value instanceof Map<?,?> m))return new String[]{path,"invalid_type"};
    for(Object k:m.keySet())if(shape.stream().noneMatch(p->p.get("name").equals(k)))return new String[]{path+"."+k,"unknown_field"};
    for(var p:shape){
      String name=(String)p.get("name"),where=path+"."+name;
      if(!m.containsKey(name)){if(Boolean.TRUE.equals(p.get("required")))return new String[]{where,"required"};continue;}
      Object v=m.get(name);
      if(v==null){if(!Boolean.TRUE.equals(p.get("nullable")))return new String[]{where,"required"};continue;}
      if("object".equals(p.get("type"))){var issue=valueShapeIssue((List<Map<String,Object>>)p.get("shape"),v,where);if(issue!=null)return issue;continue;}
      String code=valueScalarIssue(p,v);
      if(code!=null)return new String[]{where,code};
    }
    return null;
  }
  @SuppressWarnings("unchecked")
  private static String[] structuredIssue(Manifest.Field f,Object value){
    var v=valueSpec(f);
    if("object".equals(v.get("kind")))return valueShapeIssue((List<Map<String,Object>>)v.get("shape"),value,f.name());
    if(!(value instanceof List<?> list))return new String[]{f.name(),"invalid_type"};
    if(list.size()>intOf(v.get("maxItems"),0)||list.size()<intOf(v.get("minItems"),0))return new String[]{f.name(),"out_of_range"};
    var items=(Map<String,Object>)v.get("items");
    for(int i=0;i<list.size();i++){String code=valueScalarIssue(items,list.get(i));if(code!=null)return new String[]{f.name()+"["+i+"]",code};}
    if(Boolean.TRUE.equals(v.get("distinct"))&&new java.util.HashSet<>(list).size()!=list.size())return new String[]{f.name(),"duplicate_item"};
    return null;
  }
  // Stored in declared order (JSON keeps it), so both targets read the same order.
  @SuppressWarnings("unchecked")
  private static Map<String,Object> canonicalValue(List<Map<String,Object>> shape,Map<?,?> value){
    var out=new LinkedHashMap<String,Object>();
    for(var p:shape){
      String name=(String)p.get("name");
      if(!value.containsKey(name))continue;
      Object v=value.get(name);
      out.put(name,"object".equals(p.get("type"))&&v!=null?canonicalValue((List<Map<String,Object>>)p.get("shape"),(Map<?,?>)v):v);
    }
    return out;
  }
  @SuppressWarnings("unchecked")
  private static Object jsonValue(Manifest.Field f,Object v){
    if(v==null)return null;
    var spec=valueSpec(f);
    Object canonical="object".equals(spec.get("kind"))?canonicalValue((List<Map<String,Object>>)spec.get("shape"),(Map<?,?>)v):v;
    try{
      var json=new org.postgresql.util.PGobject();
      json.setType("json");
      json.setValue(new tools.jackson.databind.ObjectMapper().writeValueAsString(canonical));
      return json;
    }catch(java.sql.SQLException ex){throw new IllegalStateException(ex);}
  }
  private static String linkIdentifier(Map<String,Object> p,String key){
    Object v=p.get(key);
    if(!(v instanceof String s)||!s.matches("[a-z][a-z0-9_]{0,62}"))throw new IllegalStateException("Unsafe link identifier");
    return s;
  }
  // GEN-6: naming targets needs their read grant (403 before any write).
  private static void linkAuthority(List<Manifest.Field> links,Authentication user){
    for(var f:links){
      var p=link(f);
      if(p.get("readCapability") instanceof String cap&&!granted(user,cap))throw new ResponseStatusException(HttpStatus.FORBIDDEN,"Missing reference read authority");
    }
  }
  // GEN-6: replace the links of one owner row, in list order, inside the dispatch transaction.
  // Creating a missing target needs its create grant: without it, a missing name is a 403 and the transaction rolls back.
  private void writeLinks(List<Manifest.Field> links,Object owner,Map<String,Object> body,boolean replace,Authentication user){
    for(var f:links){
      var p=link(f);
      List<?> keys=body.get(f.name()) instanceof List<?> l?l:List.of();
      String t=linkIdentifier(p,"table"),oc=linkIdentifier(p,"ownerColumn"),tc=linkIdentifier(p,"targetColumn"),pc=linkIdentifier(p,"positionColumn");
      String tt=linkIdentifier(p,"targetTable"),ti=linkIdentifier(p,"targetIdentity"),tk=linkIdentifier(p,"targetKey");
      if(replace)jdbc.update("DELETE FROM "+t+" WHERE "+oc+"=:owner",Map.of("owner",owner));
      if(keys.isEmpty())continue;
      boolean creates="create".equals(p.get("mode"))&&(!(p.get("createCapability") instanceof String cap)||granted(user,cap));
      if(creates)
        for(Object k:new java.util.TreeSet<Object>(keys))
          jdbc.update("INSERT INTO "+tt+" ("+tk+") VALUES (:k) ON CONFLICT ("+tk+") DO NOTHING",Map.of("k",k));
      var byKey=new java.util.HashMap<Object,Object>();
      for(var r:jdbc.queryForList("SELECT "+ti+" AS id,"+tk+" AS k FROM "+tt+" WHERE "+tk+" IN (:keys) FOR KEY SHARE",Map.of("keys",keys)))
        byKey.put(r.get("k"),r.get("id"));
      for(int i=0;i<keys.size();i++)if(!byKey.containsKey(keys.get(i))){
        if("create".equals(p.get("mode"))&&!creates)throw new ResponseStatusException(HttpStatus.FORBIDDEN,"Missing reference create authority");
        throw new InvalidInputField(f.name()+"["+i+"]","reference");
      }
      for(int i=0;i<keys.size();i++)
        jdbc.update("INSERT INTO "+t+" ("+oc+","+tc+","+pc+") VALUES (:owner,:target,:pos)",Map.of("owner",owner,"target",byKey.get(keys.get(i)),"pos",i));
    }
  }
  // GEN-5: lock the row, check owner/override/parent owner, then write, all in
  // the @Transactional dispatch: any refusal or failure rolls back the whole operation.
  // F2: each named row must exist (400) and be one the writer may write (403).
  // The owner of such a row never changes and the restricting reference keeps
  // it from being deleted while named, so the check holds when the write commits.
  private void namedRowAuthority(Manifest.Entity e,List<Manifest.NamedRow> rows,Map<String,Object> body,Authentication user){
    for(var r:rows){
      if(!body.containsKey(r.field()))continue;
      var f=e.fields().stream().filter(x->x.name().equals(r.field())).findFirst().orElseThrow();
      Object value=body.get(r.field());
      if(value==null&&f.nullable())continue;
      if(f.type().equals("int32")?!(value instanceof Integer):!(value instanceof String))throw new InvalidInputField(r.field(),"invalid_type");
      var found=jdbc.queryForList(r.lock(),new MapSqlParameterSource().addValue("value",value));
      if(found.size()!=1)throw new InvalidInputField(r.field(),"reference");
      if(!user.getName().equals(found.get(0).get("o"))&&!(r.override()!=null&&granted(user,r.override())))
        throw new ResponseStatusException(HttpStatus.FORBIDDEN,"Missing reference write authority");
    }
  }
  // F2: under shared access a record the writer cannot read is answered as
  // missing (400), one read below the reference's level as forbidden (403).
  private void sharedNamedAuthority(Manifest.Entity e,List<Manifest.SharedNamed> rows,Map<String,Object> body,Authentication user){
    for(var r:rows){
      if(!body.containsKey(r.field()))continue;
      var f=e.fields().stream().filter(x->x.name().equals(r.field())).findFirst().orElseThrow();
      Object value=body.get(r.field());
      if(value==null&&f.nullable())continue;
      if(f.type().equals("int32")?!(value instanceof Integer):!(value instanceof String))throw new InvalidInputField(r.field(),"invalid_type");
      var found=jdbc.queryForList(r.lock(),new MapSqlParameterSource().addValue("subject",user.getName())
        .addValue("bypass",r.override()!=null&&granted(user,r.override())).addValue("value",value));
      int level=found.size()==1?((Number)found.get(0).get("l")).intValue():0;
      if(level<1)throw new InvalidInputField(r.field(),"reference");
      if(level<r.need())throw new ResponseStatusException(HttpStatus.FORBIDDEN,"Missing access level on the referenced record");
      // F2: nothing is added or moved under a locked record.
      if(Boolean.TRUE.equals(found.get(0).get("k")))throw new ResponseStatusException(HttpStatus.FORBIDDEN,"The referenced record is locked");
    }
  }
  // F2: a record never moves inside itself or below its own descendants, nor past the depth bound.
  private void treeMove(Manifest.SharedTree tree,Object value,Object key){
    var found=jdbc.queryForList(tree.move(),new MapSqlParameterSource().addValue("value",value).addValue("key",key));
    int c=found.size()==1?((Number)found.get(0).get("c")).intValue():1;
    if(c==1)throw new InvalidInputField(tree.field(),"cycle");
    if(c!=0)throw new InvalidInputField(tree.field(),"depth");
  }
  // F4: the request of a document: the row and its lines checked as a create
  // checks them, without what the server derives; then its function writes it all.
  private Map<String,Object> createDocument(Manifest.Entity e,Manifest.Document d,Map<String,Object> body,Authentication user){
    if(body==null)throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Expected JSON object");
    if(user==null||!user.isAuthenticated())throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
    var own=new java.util.HashSet<String>();var lineDerived=new java.util.HashSet<String>();
    for(String x:d.derived()){
      if(!x.contains("."))own.add(x);
      else if(d.rowsField()!=null&&x.startsWith(d.rowsField()+"."))lineDerived.add(x.substring(d.rowsField().length()+1));
    }
    for(String n:own)if(body.containsKey(n))throw new InvalidInputField(n,"server_managed");
    var parent=new LinkedHashMap<String,Object>(body);
    var lines=new ArrayList<Map<String,Object>>();
    if(d.rowsField()!=null){
      Object raw=parent.remove(d.rowsField());
      if(!(raw instanceof List<?> list)||list.isEmpty()||list.size()>d.maxRows())throw new InvalidInputField(d.rowsField(),"size");
      var child=Manifest.ENTITIES.stream().filter(x->x.name().equals(d.childEntity())).findFirst().orElseThrow();
      var link=child.fields().stream().filter(f->e.name().equals(f.referenceTarget())).findFirst().orElseThrow();
      var allowed=new java.util.HashSet<String>();
      for(var f:child.fields())if(documentInput(child,f)&&!f.name().equals(link.name())&&!lineDerived.contains(f.name()))allowed.add(f.name());
      for(Object item:list){
        if(!(item instanceof Map<?,?> m))throw new InvalidInputField(d.rowsField(),"invalid_type");
        var line=new LinkedHashMap<String,Object>();
        m.forEach((k,v)->line.put(String.valueOf(k),v));
        for(String n:lineDerived)if(line.containsKey(n))throw new InvalidInputField(d.rowsField()+"."+n,"server_managed");
        var joined=new LinkedHashMap<String,Object>(line);
        joined.put(link.name(),"int32".equals(link.type())?(Object)Integer.valueOf(1):"x");
        var writable=new java.util.HashSet<String>(allowed);writable.add(link.name());
        validate(child,joined,true,writable);
        lines.add(line);
      }
    }
    var allowedParent=new java.util.HashSet<String>();
    for(var f:e.fields())if(documentInput(e,f)&&!own.contains(f.name()))allowedParent.add(f.name());
    // The author (@ownerIdentity) is the caller, written by the function: never sent.
    var checkedParent=new LinkedHashMap<String,Object>(parent);
    if(e.ownerField()!=null){
      if(parent.containsKey(e.ownerField()))throw new InvalidInputField(e.ownerField(),"server_managed");
      checkedParent.put(e.ownerField(),"x");allowedParent.add(e.ownerField());
    }
    validate(e,checkedParent,true,allowedParent);
    var plan=Manifest.SHARED_ACCESS.get(e.name());
    if(!d.function().matches("protocolia_doc_[a-z0-9_]{1,60}"))throw new IllegalStateException("Document plan mismatch");
    Object key;
    try{
      var mapper=new tools.jackson.databind.json.JsonMapper();
      key=jdbc.queryForList("SELECT "+d.function()+"(:subject,:bypass,CAST(:parent AS jsonb),CAST(:lines AS jsonb)) AS k",
        new MapSqlParameterSource().addValue("subject",user.getName()).addValue("bypass",plan.override()!=null&&granted(user,plan.override()))
          .addValue("parent",mapper.writeValueAsString(parent)).addValue("lines",mapper.writeValueAsString(lines))).get(0).get("k");
    }catch(DataAccessException ex){throw derivationFailure(ex);}
    return row(e,String.valueOf(key),null,false,user);
  }
  private boolean documentInput(Manifest.Entity e,Manifest.Field f){
    return !f.computed()&&!serverTimestamp(e,f)&&!(Manifest.SERVER_IDENTITIES.contains(e.name())&&f.name().equals(e.identity()))&&
      !f.name().equals(e.ownerField())&&!"list".equals(f.type())&&!"object".equals(f.type());
  }
  // F4: a row recomputed from its declared derivations, under the caller's level.
  private Map<String,Object> recompute(Manifest.Entity e,String function,String key,Authentication user){
    if(user==null||!user.isAuthenticated())throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
    if(!function.matches("protocolia_recompute_[a-z0-9_]{1,60}"))throw new IllegalStateException("Recompute plan mismatch");
    var plan=Manifest.SHARED_ACCESS.get(e.name());
    Object k;
    try{k=keyValue(e,key);}catch(RuntimeException ex){throw new ResponseStatusException(HttpStatus.NOT_FOUND);}
    try{
      jdbc.queryForList("SELECT "+function+"(:subject,:bypass,:key) AS k",new MapSqlParameterSource().addValue("subject",user.getName())
        .addValue("bypass",plan.override()!=null&&granted(user,plan.override())).addValue("key",k));
    }catch(DataAccessException ex){throw derivationFailure(ex);}
    return row(e,key,null,false,user);
  }
  // F4: what a document or recomputation refused, as an answer.
  private RuntimeException derivationFailure(DataAccessException ex){
    String message=null;
    for(Throwable cause=ex;cause!=null;cause=cause.getCause())
      if(cause instanceof org.postgresql.util.PSQLException p&&p.getServerErrorMessage()!=null)message=p.getServerErrorMessage().getMessage();
    if(constraintSqlState(ex,"PZ422"))return new ResponseStatusException(HttpStatus.valueOf(422),message==null?"Unprocessable":message);
    if(constraintSqlState(ex,"PZ404"))return new ResponseStatusException(HttpStatus.NOT_FOUND);
    if(constraintSqlState(ex,"PZ403"))return new ResponseStatusException(HttpStatus.FORBIDDEN,message==null?"Forbidden":message);
    if(constraintSqlState(ex,"PZ400")){
      var m=message==null?null:java.util.regex.Pattern.compile("^reference:([A-Za-z][A-Za-z0-9_]*)$").matcher(message);
      return m!=null&&m.matches()?new InvalidInputField(m.group(1),"reference"):new InvalidInputField("lines","size");
    }
    for(String state:List.of("23503","23514","23502","22003","22P02"))if(constraintSqlState(ex,state))return new ResponseStatusException(HttpStatus.BAD_REQUEST,"Validation failed");
    if(constraintSqlState(ex,"23505"))return new ResponseStatusException(HttpStatus.CONFLICT);
    return ex;
  }
  /** F2: the caller's effective level on each answered record (@callerLevel), from the level function. */
  private Object withCallerLevel(Manifest.Entity e,Manifest.SharedAccess plan,Object data,Authentication user){
    if(plan==null||plan.callerLevel()==null&&plan.hidden().isEmpty()||data==null||user==null)return data;
    if(!plan.function().matches("[a-z_][a-z0-9_]{0,62}"))throw new IllegalStateException("Shared access plan mismatch");
    boolean page=data instanceof Map<?,?> m&&m.get("items") instanceof List<?>;
    List<?> rows=page?(List<?>)((Map<?,?>)data).get("items"):List.of(data);
    var keys=new java.util.ArrayList<Object>();
    for(Object r:rows)if(r instanceof Map<?,?> m&&m.get(e.identity())!=null)keys.add(m.get(e.identity()));
    if(keys.isEmpty())return data;
    var levels=new java.util.HashMap<String,Integer>();
    for(var found:jdbc.queryForList("SELECT t."+e.identityColumn()+" AS k, "+plan.function()+"(:subject,:bypass,t."+e.identityColumn()+") AS l FROM "+e.table()+" t WHERE t."+e.identityColumn()+" IN (:keys)",
        new MapSqlParameterSource().addValue("subject",user.getName()).addValue("bypass",plan.override()!=null&&granted(user,plan.override())).addValue("keys",keys)))
      levels.put(String.valueOf(found.get("k")),((Number)found.get("l")).intValue());
    java.util.function.Function<Object,Object> mark=r->{
      if(!(r instanceof Map<?,?> m))return r;
      var record=new LinkedHashMap<String,Object>();
      m.forEach((k,v)->record.put(String.valueOf(k),v));
      int l=levels.getOrDefault(String.valueOf(m.get(e.identity())),0);
      // F4: a property above the caller's level on the row is not answered (@readLevel).
      plan.hidden().forEach((field,need)->{if(l<need)record.remove(field);});
      if(plan.callerLevel()!=null)record.put(plan.callerLevel(),l>=3?"admin":l>=2?"write":"read");
      return record;
    };
    if(!page)return mark.apply(data);
    var out=new LinkedHashMap<String,Object>();
    ((Map<?,?>)data).forEach((k,v)->out.put(String.valueOf(k),v));
    out.put("items",rows.stream().map(mark).toList());
    return out;
  }
  private int accessLevel(Manifest.AccessCheck a,Object key,Authentication user){
    if(!a.function().matches("[a-z_][a-z0-9_]{0,62}"))throw new IllegalStateException("Shared access plan mismatch");
    Integer level=jdbc.queryForObject("SELECT "+a.function()+"(:subject,:bypass,:id)",new MapSqlParameterSource().addValue("subject",user.getName())
      .addValue("bypass",a.override()!=null&&granted(user,a.override())).addValue("id",key),Integer.class);
    return level==null?0:level;
  }
  /** F2: one guarded write over many rows inside the @Transactional dispatch.
   * Rows are written in identity order, each checked as the single write
   * checks it; the first refusal or failure rolls every row back. */
  private List<Object> batchWrite(Manifest.Entity e,Manifest.Op op,Manifest.Batch b,Map<String,Object> body,Authentication user){
    var inner=Manifest.OPS.stream().filter(o->o.name().equals(b.of())).findFirst().orElseThrow(()->new IllegalStateException("Batch plan mismatch"));
    var g=Manifest.GUARDED_WRITES.get(inner.name());
    if(g==null||!inner.entity().equals(e.name())||!g.mode().equals(b.mode())||!inner.capability().equals(op.capability()))throw new IllegalStateException("Batch plan mismatch");
    if(user==null||!user.isAuthenticated())throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
    if(body==null)throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Expected JSON object");
    for(String name:body.keySet())if(!name.equals(b.ids())&&!name.equals(b.changes()))throw new InvalidInputField(name,"unknown_field");
    if(!(body.get(b.ids()) instanceof List<?> ids)||ids.isEmpty()||ids.size()>b.max())throw new InvalidInputField(b.ids(),"size");
    var keys=new java.util.ArrayList<String>();
    for(Object id:ids){
      boolean ok=b.identityType().equals("int32")?(id instanceof Integer||id instanceof Long l&&l>=Integer.MIN_VALUE&&l<=Integer.MAX_VALUE||id instanceof Short):id instanceof String str&&!str.isEmpty();
      if(!ok)throw new InvalidInputField(b.ids(),"type");
      keys.add(String.valueOf(id));
    }
    if(new java.util.HashSet<>(keys).size()!=keys.size())throw new InvalidInputField(b.ids(),"duplicate");
    Map<String,Object> changes=null;
    if(b.changes()!=null){
      if(!body.containsKey(b.changes()))throw new InvalidInputField(b.changes(),"required");
      if(!(body.get(b.changes()) instanceof Map<?,?> m))throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Expected JSON object");
      changes=new LinkedHashMap<>();
      for(var en:m.entrySet())changes.put(String.valueOf(en.getKey()),en.getValue());
    }
    var order=new java.util.ArrayList<>(keys);
    if(b.identityType().equals("int32"))order.sort(java.util.Comparator.comparingLong(Long::parseLong));else java.util.Collections.sort(order);
    var written=new java.util.HashMap<String,Map<String,Object>>();
    for(String key:order)written.put(key,guardedWrite(e,g,Manifest.EDIT_NAMED_ROWS.getOrDefault(inner.name(),List.of()),
      Manifest.ACCESS_CHECKS.get(inner.name()),Manifest.SHARED_EDIT_NAMED.getOrDefault(inner.name(),List.of()),key,null,changes,user));
    if(b.mode().equals("delete"))return List.of();
    var sensitive=e.fields().stream().filter(f->f.readCapability()!=null&&!granted(user,f.readCapability())).map(Manifest.Field::name).toList();
    var items=new java.util.ArrayList<Object>();
    for(String key:keys){
      var record=new LinkedHashMap<String,Object>(written.get(key));
      sensitive.forEach(record::remove);
      items.add(readResponse(inner,record));
    }
    return items;
  }
  private Map<String,Object> guardedWrite(Manifest.Entity e,Manifest.GuardedWrite g,List<Manifest.NamedRow> namedRows,Manifest.AccessCheck access,
      List<Manifest.SharedNamed> sharedNamed,String id,Object parent,Map<String,Object> body,Authentication user){
    if(!g.entity().equals(e.name())||!g.table().equals(e.table()))throw new IllegalStateException("Guarded write plan mismatch");
    if(user==null||!user.isAuthenticated())throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
    if(id==null)throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    List<String> names=List.of();
    if(g.mode().equals("edit")){
      var allowed=g.fields().stream().map(Manifest.GuardedField::name).toList();
      if(body==null)throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Expected JSON object");
      names=List.copyOf(body.keySet());
      for(String name:names)if(!allowed.contains(name)){
        var f=e.fields().stream().filter(x->x.name().equals(name)).findFirst().orElse(null);
        boolean managed=f!=null&&(name.equals(e.ownerField())||name.equals(e.identity())||serverTimestamp(e,f));
        throw new InvalidInputField(name,f==null?"unknown_field":managed?"server_managed":"not_editable");
      }
      if(names.isEmpty())throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Expected at least one field");
      if(g.replace())for(String name:allowed)if(!names.contains(name))throw new InvalidInputField(name,"required");
      validate(e,body,false,Set.copyOf(allowed));
      final List<String> named=names;
      linkAuthority(e.fields().stream().filter(f->link(f)!=null&&named.contains(f.name())).toList(),user);
      for(var r:g.referenceReads())
        if(names.contains(r.field())&&!granted(user,r.capability()))throw new ResponseStatusException(HttpStatus.FORBIDDEN,"Missing reference read authority");
    }else if(body!=null&&!body.isEmpty())throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Unexpected request body");
    Object key=keyValue(e,id);
    var shared=Manifest.SHARED_ACCESS.get(e.name());
    var tree=shared==null?null:shared.tree();
    boolean moving=g.mode().equals("edit")&&tree!=null&&names.contains(tree.field());
    // Moves in a hierarchy are serialized per kind, before any row lock.
    if(moving)jdbc.queryForList(tree.lock(),new MapSqlParameterSource());
    var lockArgs=new MapSqlParameterSource().addValue("id",key);
    if(g.lock().contains(":parent"))lockArgs.addValue("parent",parent);
    var locked=jdbc.queryForList(g.lock(),lockArgs);
    if(locked.size()!=1)throw new ResponseStatusException(HttpStatus.NOT_FOUND);
    // F2: a row the writer cannot read is missing; below the level it needs, forbidden.
    if(access!=null){
      int level=accessLevel(access,key,user);
      if(level<Math.max(1,access.read()))throw new ResponseStatusException(HttpStatus.NOT_FOUND);
      // F2: a principal may leave its own grant ("p", plan with "leave").
      Object principal=locked.get(0).get("p");
      boolean leaving=principal!=null&&principal.equals(user.getName());
      if(level<access.need()&&!leaving)throw new ResponseStatusException(HttpStatus.FORBIDDEN,"Missing access level");
      // F2: a row under a locked record is read-only ("k").
      if(Boolean.TRUE.equals(locked.get(0).get("k")))throw new ResponseStatusException(HttpStatus.FORBIDDEN,"The record is locked");
    }
    if(g.ownerColumn()!=null){
      var row=locked.get(0);
      boolean allowed=user.getName().equals(row.get("o"))||(g.override()!=null&&granted(user,g.override()))||
        (g.mode().equals("delete")&&g.parentOwner()&&user.getName().equals(row.get("po")));
      if(!allowed)throw g.denial()==404?new ResponseStatusException(HttpStatus.NOT_FOUND):new OwnerRefusal();
    }
    if(g.mode().equals("edit")){final List<String> named=names;namedRowAuthority(e,namedRows.stream().filter(r->named.contains(r.field())).toList(),body,user);
      sharedNamedAuthority(e,sharedNamed.stream().filter(r->named.contains(r.field())).toList(),body,user);
      if(moving&&body.get(tree.field())!=null)treeMove(tree,body.get(tree.field()),key);}
    try{
      switch(g.mode()){
        case "edit" -> {
          java.util.function.Function<String,Manifest.Field> declared=n->e.fields().stream().filter(x->x.name().equals(n)).findFirst().orElseThrow();
          writeLinks(g.fields().stream().filter(f->body.containsKey(f.name())).map(f->declared.apply(f.name())).filter(f->link(f)!=null).toList(),key,body,true,user);
          var fields=g.fields().stream().filter(f->body.containsKey(f.name())&&link(declared.apply(f.name()))==null).toList();
          var args=new MapSqlParameterSource().addValue("id",key);
          var sets=new java.util.ArrayList<String>();
          for(int i=0;i<fields.size();i++){
            var f=fields.get(i);
            sets.add("\""+f.column()+"\"=:v"+i);
            args.addValue("v"+i,sqlValue(declared.apply(f.name()),body.get(f.name())));
          }
          if(!sets.isEmpty()&&jdbc.update("UPDATE \""+g.table()+"\" SET "+String.join(",",sets)+" WHERE \""+g.identity()+"\"=:id",args)!=1)
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }
        case "transition" -> {
          if(jdbc.update(g.write(),new MapSqlParameterSource().addValue("to",g.to()).addValue("id",key).addValue("from",g.from()))!=1)
            throw new ResponseStatusException(HttpStatus.CONFLICT,"State changed");
        }
        default -> {
          if(jdbc.update(g.write(),new MapSqlParameterSource().addValue("id",key))!=1)throw new ResponseStatusException(HttpStatus.NOT_FOUND);
          return null;
        }
      }
    }catch(DataIntegrityViolationException ex){
      if(constraintSqlState(ex,"23503")&&g.mode().equals("delete"))
        throw new ResponseStatusException(HttpStatus.CONFLICT,"Referenced by another resource");
      if(constraintSqlState(ex,"23503")){
        for(var f:g.fields())if(foreignKeyViolation(ex,"fk_"+g.table()+"_"+f.column()))throw new InvalidInputField(f.name(),"reference");
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Constraint violation",ex);
      }
      // A value another row already holds is a conflict, as on the NestJS target.
      if(constraintSqlState(ex,"23505"))throw new ResponseStatusException(HttpStatus.CONFLICT,"Duplicate unique value",ex);
      // F2: a database rule refused the value (a check, or an account that cannot reach the row).
      if(constraintSqlState(ex,"23514")||constraintSqlState(ex,"23502"))throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Constraint violation",ex);
      throw ex;
    }
    return serialized(jdbc.queryForMap(selectSql(e)+" WHERE "+e.identityColumn()+" = :key",new MapSqlParameterSource().addValue("key",key)),e);
  }
  private Map<String,Object> patch(Manifest.Entity e, Manifest.Op op, String id,
      Map<String,Object> body, String subject,String ifMatch) {
    if(op.audit().isEmpty()){
      validate(e, body, false, Set.of(op.field()));
      if (!body.containsKey(op.input())) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    }else{
      if(body==null||body.size()!=2||!body.containsKey(op.input())||
          !body.containsKey("expected"))
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Expected field and previous value");
      if(java.util.Objects.equals(body.get(op.input()),body.get("expected")))
        throw new ResponseStatusException(HttpStatus.CONFLICT,"New value matches the previous value");
      validate(e,java.util.Collections.singletonMap(op.input(),body.get(op.input())),false,Set.of(op.field()));
      validate(e,java.util.Collections.singletonMap(op.input(),body.get("expected")),false,Set.of(op.field()));
    }
    var versionedCreator=Manifest.OPS.stream()
      .filter(x->x.createDetails()!=null&&x.createDetails().versioned()&&
        x.createDetails().childEntity().equals(e.name())).findFirst().orElse(null);
    Manifest.Entity versionedParent=null;
    String versionedParentId=null;
    if(versionedCreator!=null){
      if(id==null)throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
      var plan=versionedCreator.createDetails();
      var field=e.fields().stream().filter(f->f.name().equals(plan.parentField())).findFirst().orElseThrow();
      var keys=jdbc.queryForList("SELECT "+field.column()+" FROM "+e.table()+
        " WHERE "+e.identityColumn()+"=:id",Map.of("id",id),String.class);
      if(keys.size()!=1)throw new ResponseStatusException(HttpStatus.NOT_FOUND);
      versionedParentId=keys.get(0);
      versionedParent=Manifest.ENTITIES.stream().filter(x->x.name().equals(versionedCreator.entity()))
        .findFirst().orElseThrow();
      assertDocumentVersion(versionedParent,versionedParentId,ifMatch);
    }
    String col = e.fields().stream().filter(f -> f.name().equals(op.field())).findFirst().orElseThrow().column();
    if(e.ownerField()!=null&&(subject==null||e.ownerField().equals(op.field())))
      throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    var params=new MapSqlParameterSource().addValue("key",keyValue(e,id)).addValue("value",body.get(op.input()));
    if(e.ownerField()!=null)params.addValue("owner",subject);
    String guard=e.ownerField()==null?"":" AND "+e.ownerColumn()+"=:owner";
    if(!op.audit().isEmpty()){
      params.addValue("expected",body.get("expected"));
      guard+=" AND "+col+" IS NOT DISTINCT FROM :expected";
    }
    var alias=Manifest.RESOURCE_ALIASES.get(e.name());
    if(alias!=null){
      if(e.ownerField()==null||subject==null||!alias.source().equals(op.field()))throw new ResponseStatusException(HttpStatus.FORBIDDEN);
      params.addValue("slug",resourceSlug(body.get(op.input())));
      try{
        var ids=jdbc.queryForList("UPDATE "+e.table()+" SET "+col+"=:value,"+alias.column()+"=:slug WHERE "+alias.column()+"=:key AND "+e.ownerColumn()+"=:owner RETURNING "+e.identityColumn(),params,String.class);
        if(ids.size()!=1)throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        return row(e,ids.get(0),subject);
      }catch(DataIntegrityViolationException ex){
        if(constraintSqlState(ex,"23505"))throw new ResponseStatusException(HttpStatus.CONFLICT,"Alias already exists",ex);
        throw ex;
      }
    }
    int changed;
    try {
      // CAS arbitrates stale writers without read-before-write races.
      changed=jdbc.update("UPDATE "+e.table()+" SET "+col+"=:value WHERE "+e.identityColumn()+"=:key"+guard,params);
    } catch (DataIntegrityViolationException ex) {
      if(constraintSqlState(ex,"23505"))
        throw new ResponseStatusException(HttpStatus.CONFLICT,"Compound business key already exists",ex);
      if(constraintSqlState(ex,"23514")||constraintSqlState(ex,"23502"))
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Constraint violation",ex);
      throw ex;
    }
    if(changed==0){
      var current=row(e,id,subject);
      // Someone else's row (readable under an owner scope "writes") is not found for writing.
      if(e.ownerField()!=null&&!java.util.Objects.equals(current.get(e.ownerField()),subject))
        throw new ResponseStatusException(HttpStatus.NOT_FOUND);
      throw new ResponseStatusException(HttpStatus.CONFLICT,"Stale expected value");
    }
    if(versionedParent!=null)incrementDocumentVersion(versionedParent,versionedParentId);
    return row(e,id,subject);
  }

  private Map<String,Object> reassignReference(Manifest.Entity e, Manifest.Op op, String id, Map<String,Object> body) {
    if(id==null||body==null||body.size()!=2||!body.containsKey("expected")||!body.containsKey(op.input()))
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Expected previous and new reference");
    var previous=body.get("expected");
    var next=body.get(op.input());
    if(previous==null||next==null)throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    validate(e,Map.of(op.input(),previous),false,Set.of(op.input()));
    validate(e,Map.of(op.input(),next),false,Set.of(op.input()));
    if(previous.equals(next))throw new ResponseStatusException(HttpStatus.CONFLICT,"Relation is unchanged");
    String col=e.fields().stream().filter(f->f.name().equals(op.field())).findFirst().orElseThrow().column();
    try {
      int changed=jdbc.update("UPDATE "+e.table()+" SET "+col+"=:next WHERE "+
          e.identityColumn()+"=:key AND "+col+"=:expected",
          Map.of("key",id,"expected",previous,"next",next));
      if(changed==0){
        row(e,id);
        throw new ResponseStatusException(HttpStatus.CONFLICT,"Reference changed concurrently");
      }
    }catch(DataIntegrityViolationException ex){
      if(constraintSqlState(ex,"23503"))
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Referenced resource does not exist");
      throw ex;
    }
    return row(e,id);
  }

  private Map<String,Object> replaceDetails(Manifest.Entity parent,Manifest.Op op,String id,
      Map<String,Object> body,Authentication user,String ifMatch) {
    var creator=Manifest.OPS.stream().filter(x->x.entity().equals(parent.name())&&
      x.createDetails()!=null&&x.createDetails().versioned()).findFirst()
      .orElseThrow(()->new IllegalStateException("Missing versioned details creator"));
    var plan=creator.createDetails();
    var child=Manifest.ENTITIES.stream().filter(x->x.name().equals(plan.childEntity()))
      .findFirst().orElseThrow();
    var createOp=Manifest.OPS.stream().filter(x->x.entity().equals(child.name())&&
      x.kind().equals("create")).findFirst().orElseThrow();
    var deleteOp=Manifest.OPS.stream().filter(x->x.entity().equals(child.name())&&
      x.kind().equals("delete")).findFirst().orElseThrow();
    if(user==null||user.getAuthorities().stream().noneMatch(a->
       a.getAuthority().equals(createOp.capability()))||
       user.getAuthorities().stream().noneMatch(a->
       a.getAuthority().equals(deleteOp.capability())))
      throw new ResponseStatusException(HttpStatus.FORBIDDEN,"Both child mutation permissions required");
    if(id==null||body==null||body.size()!=1||
       !(body.get(plan.rowsField()) instanceof java.util.List<?> rows)||
       rows.isEmpty()||rows.size()>plan.maxRows())
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Expected 1..20 replacement rows");
    var writable=child.fields().stream().filter(f->!f.computed())
      .map(Manifest.Field::name).collect(java.util.stream.Collectors.toSet());
    var incoming=new java.util.ArrayList<Map<String,Object>>();
    var keys=new java.util.HashSet<String>();
    for(var raw:rows){
      if(!(raw instanceof Map<?,?> values)||values.keySet().stream()
          .anyMatch(x->!(x instanceof String)))
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid replacement row");
      var row=new java.util.LinkedHashMap<String,Object>();
      for(var item:values.entrySet())row.put((String)item.getKey(),item.getValue());
      if(row.containsKey(plan.parentField()))
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Parent reference is server-managed");
      row.put(plan.parentField(),id);
      validate(child,row,true,writable);
      var key=(String)row.get(child.identity());
      if(!keys.add(key))
        throw new ResponseStatusException(HttpStatus.CONFLICT,"Duplicate replacement identity");
      incoming.add(row);
    }
    // Same parent-first lock as all B17 child mutations.
    assertDocumentVersion(parent,id,ifMatch);
    String fk=child.fields().stream().filter(x->x.name().equals(plan.parentField()))
      .findFirst().orElseThrow().column();
    var before=jdbc.queryForList(selectSql(child)+" WHERE "+fk+"=:parent ORDER BY "+
      child.identityColumn(),Map.of("parent",id));
    try{
      jdbc.update("DELETE FROM "+child.table()+" WHERE "+fk+"=:parent",Map.of("parent",id));
      for(var old:before)for(String field:deleteOp.audit()){
        Object value=old.get(field);
        jdbc.update("INSERT INTO protocolia_audit_event "+
          "(actor,entity_name,resource_id,operation_name,field_name,before_value,after_value) "+
          "VALUES (:actor,:entity,:id,:op,:field,:old,NULL)",
          new MapSqlParameterSource().addValue("actor",user.getName())
            .addValue("entity",child.name()).addValue("id",old.get(child.identity()))
            .addValue("op",deleteOp.name()).addValue("field",field)
            .addValue("old",value==null?null:String.valueOf(value)));
      }
      var persisted=child.fields().stream().filter(f->!f.computed()).toList();
      String columns=persisted.stream().map(Manifest.Field::column).collect(java.util.stream.Collectors.joining(","));
      String binds=persisted.stream().map(f->":"+f.name()).collect(java.util.stream.Collectors.joining(","));
      for(var entry:incoming){
        var params=new MapSqlParameterSource();
        for(var field:persisted)params.addValue(field.name(),sqlValue(field,entry.get(field.name())));
        jdbc.update("INSERT INTO "+child.table()+" ("+columns+") VALUES ("+binds+")",params);
        for(String field:createOp.audit()){
          Object value=entry.get(field);
          jdbc.update("INSERT INTO protocolia_audit_event "+
            "(actor,entity_name,resource_id,operation_name,field_name,before_value,after_value) "+
            "VALUES (:actor,:entity,:id,:op,:field,NULL,:next)",
            new MapSqlParameterSource().addValue("actor",user.getName())
              .addValue("entity",child.name()).addValue("id",entry.get(child.identity()))
              .addValue("op",createOp.name()).addValue("field",field)
              .addValue("next",value==null?null:String.valueOf(value)));
        }
      }
      incrementDocumentVersion(parent,id);
    }catch(DataIntegrityViolationException error){
      if(constraintSqlState(error,"23505")||constraintSqlState(error,"23503"))
        throw new ResponseStatusException(HttpStatus.CONFLICT,"Replacement collides with existing references");
      if(constraintSqlState(error,"23502")||constraintSqlState(error,"23514"))
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid replacement data");
      throw error;
    }
    return row(parent,id,user.getName());
  }

  private Object delete(Manifest.Entity e, Manifest.Op op, String id, Authentication actor,
      String ifMatch, Map<String,Object> body) {
    if(id==null||body!=null&&!body.isEmpty())
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"DELETE has no request body");
    var creator=Manifest.OPS.stream().filter(x->x.createDetails()!=null&&
        x.createDetails().childEntity().equals(e.name())).findFirst().orElse(null);
    if(creator==null){
      if(!op.audit().isEmpty())
        throw new IllegalStateException("Nonversioned audited delete is unsupported");
      int affected;
      try{
        // An owned row is deleted only by its owner (S26); others see 404.
        if(e.ownerField()!=null&&actor==null)throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        var aliasPlan=Manifest.RESOURCE_ALIASES.get(e.name());
        if(e.ownerField()!=null&&aliasPlan!=null&&aliasPlan.forbiddenOwner()){
          var row=jdbc.queryForList("SELECT "+e.identityColumn()+" AS resource_id,"+e.ownerColumn()+" AS resource_owner FROM "+e.table()+" WHERE "+aliasPlan.column()+"=:key FOR UPDATE",Map.of("key",id));
          if(row.size()!=1)throw new ResponseStatusException(HttpStatus.NOT_FOUND);
          if(!actor.getName().equals(row.get(0).get("resource_owner")))throw new OwnerRefusal();
          affected=jdbc.update("DELETE FROM "+e.table()+" WHERE "+e.identityColumn()+"=:key AND "+e.ownerColumn()+"=:owner",Map.of("key",row.get(0).get("resource_id"),"owner",actor.getName()));
        }else affected=e.ownerField()==null?jdbc.update("DELETE FROM "+e.table()+" WHERE "+e.identityColumn()+"=:key",Map.of("key",keyValue(e,id))):
          jdbc.update("DELETE FROM "+e.table()+" WHERE "+(Manifest.RESOURCE_ALIASES.containsKey(e.name())?Manifest.RESOURCE_ALIASES.get(e.name()).column():e.identityColumn())+"=:key AND "+e.ownerColumn()+"=:owner",Map.of("key",id,"owner",actor.getName()));
      }catch(DataIntegrityViolationException ex){
        if(constraintSqlState(ex,"23503"))
          throw new ResponseStatusException(HttpStatus.CONFLICT,"Referenced by another resource");
        throw ex;
      }
      if(affected==0)throw new ResponseStatusException(HttpStatus.NOT_FOUND);
      return null;
    }
    var plan=creator.createDetails();
    if(!plan.versioned()||op.audit().isEmpty()||!op.audit().contains(plan.parentField()))
      throw new IllegalStateException("Unsafe bounded detail DELETE contract");
    if(actor==null||actor.getAuthorities().stream().noneMatch(a->
        a.getAuthority().equals(creator.capability())))
      throw new ResponseStatusException(HttpStatus.FORBIDDEN,"Parent write permission required");
    // Validate If-Match before exposing the child or touching the database.
    parseDocumentVersion(ifMatch);
    var parent=Manifest.ENTITIES.stream().filter(x->x.name().equals(creator.entity()))
      .findFirst().orElseThrow();
    String fk=e.fields().stream().filter(x->x.name().equals(plan.parentField()))
      .findFirst().orElseThrow().column();
    var childFk=jdbc.queryForList("SELECT "+fk+" FROM "+e.table()+
      " WHERE "+e.identityColumn()+"=:id",Map.of("id",id),String.class);
    if(childFk.size()!=1)throw new ResponseStatusException(HttpStatus.NOT_FOUND);
    String parentId=childFk.get(0);
    // Canonical lock order (header before child) matches POST/PATCH and
    // prevents two deletions or an append from violating the collection floor.
    assertDocumentVersion(parent,parentId,ifMatch);
    var params=Map.of("id",id,"parent",parentId);
    var before=jdbc.queryForList(selectSql(e)+" WHERE "+e.identityColumn()+
      "=:id AND "+fk+"=:parent",params);
    if(before.size()!=1)throw new ResponseStatusException(HttpStatus.NOT_FOUND);
    Number count=jdbc.queryForObject("SELECT COUNT(*) FROM "+e.table()+
      " WHERE "+fk+"=:parent",Map.of("parent",parentId),Long.class);
    if(count==null||count.longValue()<=1)
      throw new ResponseStatusException(HttpStatus.CONFLICT,"A bounded document requires at least one detail");
    int affected;
    try{
      affected=jdbc.update("DELETE FROM "+e.table()+" WHERE "+e.identityColumn()+
        "=:id AND "+fk+"=:parent",params);
    }catch(DataIntegrityViolationException ex){
      if(constraintSqlState(ex,"23503"))
        throw new ResponseStatusException(HttpStatus.CONFLICT,"Referenced by another resource");
      throw ex;
    }
    if(affected!=1)throw new ResponseStatusException(HttpStatus.CONFLICT,"Detail changed concurrently");
    // Old values only: no reconstructed payload, and audit and version commit
    // in the same @Transactional dispatch as the DELETE.
    for(String field:op.audit()){
      Object value=before.get(0).get(field);
      jdbc.update("INSERT INTO protocolia_audit_event "+
        "(actor,entity_name,resource_id,operation_name,field_name,before_value,after_value) "+
        "VALUES (:actor,:entity,:id,:op,:field,:before,NULL)",
        new MapSqlParameterSource().addValue("actor",actor.getName())
          .addValue("entity",e.name()).addValue("id",id)
          .addValue("op",op.name()).addValue("field",field)
          .addValue("before",value==null?null:String.valueOf(value)));
    }
    incrementDocumentVersion(parent,parentId);
    return null;
  }

  private Map<String,Object> transition(Manifest.Entity e, Manifest.Op op, String id,
      Map<String,Object> body,String ifMatch,String actor) {
    if (id == null || (body != null && !body.isEmpty()))
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Transition does not accept input");
    String col = e.fields().stream().filter(f -> f.name().equals(op.field())).findFirst().orElseThrow().column();
    String prefix=e.name().toLowerCase(java.util.Locale.ROOT);
    var review=Manifest.REVIEWS.get(e.name());
    if(review!=null){
      String guard=e.identityColumn()+"=:id AND "+review.column()+"=:actor AND "+e.ownerColumn()+"<>:actor";
      var params=new MapSqlParameterSource().addValue("id",id).addValue("actor",actor)
        .addValue("before",op.fromState()).addValue("after",op.toState());
      if(jdbc.update("UPDATE "+e.table()+" SET "+col+"=:after WHERE "+guard+" AND "+col+"=:before",params)!=1){
        boolean visible=!jdbc.queryForList("SELECT 1 FROM "+e.table()+" WHERE "+guard,params).isEmpty();
        throw new ResponseStatusException(visible?HttpStatus.CONFLICT:HttpStatus.NOT_FOUND);
      }
      // Dispatch records the audit before the enclosing transaction commits.
      return row(e,id,actor,true);
    }
    boolean checked=Manifest.OPS.stream().anyMatch(x->x.entity().equals(e.name())&&
      x.kind().equals("transition")&&x.capability().equals(prefix+".decide.checked"));
    String tenant=currentTenant(e);
    if(tenant!=null&&!checked){
      var params=new MapSqlParameterSource().addValue("key",id)
        .addValue("from",op.fromState()).addValue("to",op.toState())
        .addValue("tenant",tenant);
      int updated=jdbc.update("UPDATE "+e.table()+" SET "+col+"=:to WHERE "+
        e.identityColumn()+"=:key AND "+col+"=:from AND protocolia_tenant_id=:tenant",params);
      if(updated!=1){
        row(e,id); // NotFound when row is not visible to this verified tenant.
        throw new ResponseStatusException(HttpStatus.CONFLICT,"Tenant-scoped state conflict");
      }
      return row(e,id);
    }
    // Checked decisions only: the submitter is persisted server-side as part
    // of the guarded transition. A different authenticated subject is required
    // by the same PostgreSQL CAS before any terminal state change is possible.
    boolean maker=checked&&op.capability().equals(prefix+".submit");
    boolean checker=checked&&op.capability().equals(prefix+".decide.checked");
    if(maker||checker){
      if(actor==null||actor.isBlank()||actor.length()>128)
        throw new ResponseStatusException(HttpStatus.UNAUTHORIZED,"Unverified maker-checker identity");
      var p=new MapSqlParameterSource().addValue("id",id).addValue("from",op.fromState())
        .addValue("to",op.toState()).addValue("actor",actor);
      if(tenant!=null)p.addValue("tenant",tenant);
      // The enclosing @Transactional dispatch binds this to the same JDBC
      // transaction as the guarded UPDATE and audit. Not a user-supplied GUC.
      jdbc.queryForObject("SELECT set_config('protocolia.subject', :actor, true)",
        Map.of("actor",actor),String.class);
      int changed=maker?
        jdbc.update("UPDATE "+e.table()+" SET "+col+"=:to, protocolia_submitted_by=:actor WHERE "+
          e.identityColumn()+"=:id AND "+col+"=:from AND protocolia_submitted_by IS NULL"+
          (tenant==null?"":" AND protocolia_tenant_id=:tenant"),p):
        jdbc.update("UPDATE "+e.table()+" SET "+col+"=:to WHERE "+e.identityColumn()+
          "=:id AND "+col+"=:from AND protocolia_submitted_by IS NOT NULL AND "+
          "protocolia_submitted_by<>:actor"+
          (tenant==null?"":" AND protocolia_tenant_id=:tenant"),p);
      if(changed!=1){
        var existing=jdbc.queryForList("SELECT "+col+
          " AS state, protocolia_submitted_by AS maker FROM "+e.table()+
          " WHERE "+e.identityColumn()+"=:id"+
          (tenant==null?"":" AND protocolia_tenant_id=:tenant"),p);
        if(existing.isEmpty())throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        if(checker&&op.fromState().equals(existing.get(0).get("state"))&&
          actor.equals(existing.get(0).get("maker")))
          throw new ResponseStatusException(HttpStatus.FORBIDDEN,
            "Submitter cannot decide own case");
        throw new ResponseStatusException(HttpStatus.CONFLICT,
          "Maker-checker transition precondition failed");
      }
      // @Transactional dispatch commits this guarded state + audit together.
      return row(e,id);
    }
    var documentCreator=Manifest.OPS.stream().filter(o->o.entity().equals(e.name())&&
      o.createDetails()!=null&&o.createDetails().versioned()&&
      !o.createDetails().closeField().isEmpty()&&
      o.createDetails().closeField().equals(op.field())&&
      o.createDetails().closeState().equals(op.toState())).findFirst().orElse(null);
    if(documentCreator!=null){
      assertDocumentVersion(e,id,ifMatch);
      int changed=jdbc.update("UPDATE "+e.table()+" SET "+col+"=:to WHERE "+
        e.identityColumn()+"=:id AND "+col+"=:from",
        Map.of("to",op.toState(),"id",id,"from",op.fromState()));
      if(changed!=1)
        throw new ResponseStatusException(HttpStatus.CONFLICT,"Cannot close document");
      incrementDocumentVersion(e,id);
      return row(e,id);
    }
    if(op.reverseBatch()!=null){
      var reverse=op.reverseBatch();
      var columns=reverse.legs().stream()
          .flatMap(leg->java.util.stream.Stream.of(
            leg.sourceField(),leg.targetField(),leg.quantityField())).toList();
      var lookup=jdbc.queryForList("SELECT "+String.join(",",columns)+" FROM "+e.table()+
        " WHERE "+e.identityColumn()+"=:key",Map.of("key",id));
      if(lookup.isEmpty())throw new ResponseStatusException(HttpStatus.NOT_FOUND);
      var saved=lookup.get(0);
      var deltas=new java.util.TreeMap<String,Long>();
      for(var leg:reverse.legs()){
        Object a=saved.get(leg.sourceField()),b=saved.get(leg.targetField()),
          q=saved.get(leg.quantityField());
        if(!(a instanceof String source)||!(b instanceof String target)||
           !(q instanceof Number quantity)||quantity.longValue()<1||source.equals(target))
          throw new ResponseStatusException(HttpStatus.CONFLICT,"Corrupt persisted batch");
        long units=quantity.longValue();
        deltas.merge(source,units,Long::sum);
        deltas.merge(target,-units,Long::sum);
      }
      var ids=new java.util.ArrayList<String>(deltas.keySet());
      var locked=jdbc.queryForList("SELECT "+reverse.stockKeyColumn()+
        " FROM "+reverse.stockTable()+" WHERE "+reverse.stockKeyColumn()+
        " IN (:ids) ORDER BY "+reverse.stockKeyColumn()+" FOR UPDATE",
        Map.of("ids",ids),String.class);
      if(locked.size()!=ids.size())
        throw new ResponseStatusException(HttpStatus.CONFLICT,"Missing batch stock account");
      int changed=jdbc.update("UPDATE "+e.table()+" SET "+col+"=:to WHERE "+
        e.identityColumn()+"=:key AND "+col+"=:from",
        Map.of("key",id,"from",op.fromState(),"to",op.toState()));
      if(changed!=1)throw new ResponseStatusException(HttpStatus.CONFLICT,"Batch already reversed");
      for(var entry:deltas.entrySet()){
        long delta=entry.getValue();
        if(delta==0L)continue;
        long minimum=delta<0?-delta:0L;
        long maximum=delta>0?reverse.maxBalance()-delta:reverse.maxBalance();
        if(minimum>reverse.maxBalance()||maximum<0)
          throw new ResponseStatusException(HttpStatus.CONFLICT,"Batch reversal exceeds balance limits");
        int moved=jdbc.update("UPDATE "+reverse.stockTable()+" SET "+
          reverse.availableColumn()+"="+reverse.availableColumn()+"+:delta WHERE "+
          reverse.stockKeyColumn()+"=:id AND "+reverse.availableColumn()+">=:min AND "+
          reverse.availableColumn()+"<=:max",
          new MapSqlParameterSource().addValue("id",entry.getKey())
            .addValue("delta",delta).addValue("min",minimum).addValue("max",maximum));
        if(moved!=1)
          throw new ResponseStatusException(HttpStatus.CONFLICT,"Cannot restore all batch balances");
      }
      // dispatch() adds the state audit before commit, in this same transaction.
      return row(e,id);
    }
    if(op.reverseUnits()!=null){
      var reverse=op.reverseUnits();
      // Read immutable movement metadata; lock parents first in deterministic order,
      // matching CREATE's lock order. Then perform guarded state CAS and two effects.
      var lookup=jdbc.queryForList("SELECT "+reverse.sourceColumn()+","+
          reverse.targetColumn()+","+reverse.amountColumn()+" FROM "+e.table()+
          " WHERE "+e.identityColumn()+"=:key",Map.of("key",id));
      if(lookup.isEmpty())throw new ResponseStatusException(HttpStatus.NOT_FOUND);
      String from=(String)lookup.get(0).get(reverse.sourceColumn());
      String to=(String)lookup.get(0).get(reverse.targetColumn());
      int units=((Number)lookup.get(0).get(reverse.amountColumn())).intValue();
      if(from.equals(to)||units<1)
        throw new ResponseStatusException(HttpStatus.CONFLICT,"Invalid stored movement");
      var names=Map.of("source",from,"target",to);
      var rows=jdbc.queryForList("SELECT "+reverse.stockKeyColumn()+" FROM "+
          reverse.stockTable()+" WHERE "+reverse.stockKeyColumn()+
          " IN (:source,:target) ORDER BY "+reverse.stockKeyColumn()+
          " FOR UPDATE",names,String.class);
      if(rows.size()!=2)
        throw new ResponseStatusException(HttpStatus.CONFLICT,"Transfer endpoint missing");
      int stateUpdated=jdbc.update("UPDATE "+e.table()+" SET "+col+"=:to WHERE "+
          e.identityColumn()+"=:key AND "+col+"=:from",
          Map.of("key",id,"from",op.fromState(),"to",op.toState()));
      if(stateUpdated!=1)throw new ResponseStatusException(HttpStatus.CONFLICT,"Already reversed");
      var params=new MapSqlParameterSource().addValue("source",from).addValue("target",to)
          .addValue("units",units).addValue("maxAfter",reverse.maxBalance()-units);
      int debited=jdbc.update("UPDATE "+reverse.stockTable()+" SET "+
          reverse.availableColumn()+"="+reverse.availableColumn()+"-:units WHERE "+
          reverse.stockKeyColumn()+"=:target AND "+reverse.availableColumn()+">=:units",params);
      if(debited!=1)throw new ResponseStatusException(HttpStatus.CONFLICT,"Destination stock no longer available");
      int credited=jdbc.update("UPDATE "+reverse.stockTable()+" SET "+
          reverse.availableColumn()+"="+reverse.availableColumn()+"+:units WHERE "+
          reverse.stockKeyColumn()+"=:source AND "+reverse.availableColumn()+"<=:maxAfter",params);
      if(credited!=1)throw new ResponseStatusException(HttpStatus.CONFLICT,"Source capacity exceeded");
      // @Transactional dispatch writes state audit in the SAME transaction.
      return row(e,id);
    }
    if(op.exactReverse()!=null){
      var reverse=op.exactReverse();
      var before=jdbc.queryForList("SELECT "+reverse.referenceColumn()+
        " AS ledger_reference FROM "+e.table()+" WHERE "+e.identityColumn()+
        "=:key",Map.of("key",id));
      if(before.isEmpty())throw new ResponseStatusException(HttpStatus.NOT_FOUND);
      requireConsistentExactLedger(reverse.balanceTable(),reverse.balanceKey(),
        (String)before.get(0).get("ledger_reference"));
      var rows=jdbc.queryForList("UPDATE "+e.table()+" SET "+col+"=:target WHERE "+
        e.identityColumn()+"=:key AND "+col+"=:source RETURNING "+
        reverse.referenceColumn()+", "+reverse.amountColumn(),
        Map.of("key",id,"source",op.fromState(),"target",op.toState()));
      if(rows.isEmpty()){
        row(e,id);
        throw new ResponseStatusException(HttpStatus.CONFLICT,"Already reversed");
      }
      String wallet=(String)rows.get(0).get(reverse.referenceColumn());
      BigDecimal amount=(BigDecimal)rows.get(0).get(reverse.amountColumn());
      int credited=jdbc.update("UPDATE "+reverse.balanceTable()+" SET "+
        reverse.balanceColumn()+"="+reverse.balanceColumn()+"+:amount WHERE "+
        reverse.balanceKey()+"=:key AND "+reverse.balanceColumn()+"<=(:max-:amount)",
        Map.of("key",wallet,"amount",amount,"max",new BigDecimal(reverse.maxBalance())));
      if(credited!=1)throw new ResponseStatusException(HttpStatus.CONFLICT,"Cannot restore exact balance");
      return row(e,id);
    }
    if (op.release()!=null) {
      var release=op.release();
      String referenceColumn=e.fields().stream().filter(f -> f.name().equals(release.referenceField()))
          .findFirst().orElseThrow().column();
      String amountColumn=e.fields().stream().filter(f -> f.name().equals(release.amountField()))
          .findFirst().orElseThrow().column();
      var rows=jdbc.queryForList("UPDATE "+e.table()+" SET "+col+"=:target WHERE "+
          e.identityColumn()+"=:key AND "+col+"=:source RETURNING "+
          referenceColumn+", "+amountColumn,
          Map.of("key",id,"source",op.fromState(),"target",op.toState()));
      if (rows.isEmpty()) {
        row(e,id);
        throw new ResponseStatusException(HttpStatus.CONFLICT,"Reservation already processed");
      }
      String stock=(String)rows.get(0).get(referenceColumn);
      Number amount=(Number)rows.get(0).get(amountColumn);
      int credited=jdbc.update("UPDATE "+release.stockTable()+" SET "+
          release.availableColumn()+"="+release.availableColumn()+"+:amount WHERE "+
          release.stockKeyColumn()+"=:stock AND "+
          release.availableColumn()+"<=2147483647-:amount",
          Map.of("stock",stock,"amount",amount.intValue()));
      if (credited!=1)throw new ResponseStatusException(HttpStatus.CONFLICT,"Cannot restore stock");
      return row(e,id);
    }
    int changed;
    try {
      changed = jdbc.update("UPDATE "+e.table()+" SET "+col+"=:target WHERE "+
          e.identityColumn()+"=:key AND "+col+"=:source",
          Map.of("key",keyValue(e,id),"source",op.fromState(),"target",op.toState()));
    } catch (DataIntegrityViolationException ex) {
      if (constraintSqlState(ex,"23505"))
        throw new ResponseStatusException(HttpStatus.CONFLICT,"Business key already active");
      throw ex;
    }
    if (changed == 0) {
      row(e,id);
      throw new ResponseStatusException(HttpStatus.CONFLICT, "Transition precondition failed");
    }
    return row(e,id);
  }

  private static final class RelatedInputRejected extends RuntimeException {
    final int status;final Number refund;
    RelatedInputRejected(int status,Number refund){this.status=status;this.refund=refund;}
  }
  @ExceptionHandler(RelatedInputRejected.class)
  public ResponseEntity<Map<String,Object>> handleRelatedInputRejected(RelatedInputRejected ex){
    Map<String,Object> result=new java.util.LinkedHashMap<>();result.put("statusCode",ex.status);result.put("message",ex.status==400?"Invalid related input":"Related decrement conflict");
    if(ex.refund!=null)result.put("refund",ex.refund);return ResponseEntity.status(ex.status).body(result);
  }
  private Object ownedCollection(Manifest.Op op,String key,Map<String,Object> body,Authentication user){
    var p=Manifest.OWNED_COLLECTIONS.get(op.name());
    if(p==null||!p.functionName().matches("pia_owned_(delete|replace)_[0-9]+"))throw new IllegalStateException("Unbound collection lifecycle");
    if(user==null||p.authorities().stream().anyMatch(cap->user.getAuthorities().stream().noneMatch(a->a.getAuthority().equals(cap))))throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    if(body==null||p.input()!=null&&(body.size()!=1||!(body.get(p.input()) instanceof List<?>)))throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    var mapper=new tools.jackson.databind.json.JsonMapper();
    try{
      if(p.input()!=null){jdbc.queryForObject("SELECT public."+p.functionName()+"(CAST(:body AS jsonb))",Map.of("body",mapper.writeValueAsString(body.get(p.input()))),Integer.class);return null;}
      String result=jdbc.queryForObject("SELECT public."+p.functionName()+"(:key,CAST(:body AS jsonb))::text",Map.of("key",key,"body",mapper.writeValueAsString(body)),String.class);
      return mapper.readValue(result,Map.class);
    }catch(DataAccessException ex){
      if(constraintSqlState(ex,"PZ404"))throw new ResponseStatusException(HttpStatus.NOT_FOUND);
      if(List.of("PZ400","23503","23514","23502","22003").stream().anyMatch(c->constraintSqlState(ex,c)))throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
      if(List.of("PZ409","23505").stream().anyMatch(c->constraintSqlState(ex,c)))throw new ResponseStatusException(HttpStatus.CONFLICT);
      throw ex;
    }
  }
  private Map<String,Object> relatedDecrement(Manifest.Op op,Map<String,Object> body,Authentication user){
    var p=Manifest.RELATED_DECREMENTS.get(op.name());
    if(p==null||!p.functionName().matches("pia_related_decrement_[0-9]+"))throw new IllegalStateException("Unbound related decrement");
    if(user==null||p.requiredRead().stream().anyMatch(cap->user.getAuthorities().stream().noneMatch(a->a.getAuthority().equals(cap))))throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    boolean diff=p.suppliedField()!=null;
    if(!diff){
      if(body==null||body.size()!=1||!(body.get(p.input()) instanceof String key))throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
      try{Integer updated=jdbc.queryForObject("SELECT public."+p.functionName()+"(:key)",Map.of("key",key),Integer.class);return Map.of("updated",updated);}
      catch(DataAccessException ex){if(constraintSqlState(ex,"PZ400"))throw new ResponseStatusException(HttpStatus.BAD_REQUEST);if(constraintSqlState(ex,"PZ409"))throw new ResponseStatusException(HttpStatus.CONFLICT);throw ex;}
    }
    Object raw=diff&&body!=null?body.get(p.suppliedField()):null;
    Number refund=raw instanceof Number n&&Double.isFinite(n.doubleValue())?n:null;
    Integer supplied=null;
    if(diff&&refund!=null)try{supplied=new BigDecimal(refund.toString()).intValueExact();}catch(ArithmeticException|NumberFormatException ignored){}
    if(body==null||body.size()!=(diff?2:1)||!(body.get(p.input()) instanceof String key)||(diff&&(supplied==null||supplied<0)))
      throw new RelatedInputRejected(400,refund);
    try{
      Integer updated=jdbc.queryForObject("SELECT public."+p.functionName()+(diff?"(:key,CAST(:supplied AS integer))":"(:key)"),diff?Map.of("key",key,"supplied",supplied):Map.of("key",key),Integer.class);
      return Map.of(diff?p.resultField():"updated",updated);
    }
    catch(DataAccessException ex){if(constraintSqlState(ex,"PZ400"))throw new RelatedInputRejected(400,refund);if(constraintSqlState(ex,"PZ409"))throw new RelatedInputRejected(409,refund);throw ex;}
  }
  private Map<String,Object> batchIncrement(Manifest.Op op,Map<String,Object> body){
    String fn=Manifest.BATCH_INCREMENTS.get(op.name());
    if(fn==null||!fn.matches("pia_batch_increment_[0-9]+"))throw new IllegalStateException("Unbound batch increment");
    if(body==null)throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    var mapper=new tools.jackson.databind.json.JsonMapper();
    try{Integer updated=jdbc.queryForObject("SELECT public."+fn+"(CAST(:body AS jsonb))",Map.of("body",mapper.writeValueAsString(body)),Integer.class);return Map.of("updated",updated);}
    catch(DataAccessException ex){if(constraintSqlState(ex,"PZ400"))throw new ResponseStatusException(HttpStatus.BAD_REQUEST);if(constraintSqlState(ex,"PZ409"))throw new ResponseStatusException(HttpStatus.CONFLICT);throw ex;}
  }
  private Map<String,Object> increment(Manifest.Entity e, Manifest.Op op, String id, Map<String,Object> body) {
    if (body == null || body.size()!=1 || !body.containsKey(op.input()) || !(body.get(op.input()) instanceof Integer amount)
        || amount < op.inputMin() || amount > op.inputMax()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    String col = e.fields().stream().filter(f -> f.name().equals(op.field())).findFirst().orElseThrow().column();
    int changed = jdbc.update("UPDATE " + e.table() + " SET " + col + "=" + col + "+:amount WHERE " +
       e.identityColumn() + "=:key AND " + col + "<=2147483647-:amount",
       Map.of("key", id, "amount", amount));
    if (changed == 0) {
      row(e,id);
      throw new ResponseStatusException(HttpStatus.CONFLICT, "Integer overflow");
    }
    return row(e,id);
  }
}
