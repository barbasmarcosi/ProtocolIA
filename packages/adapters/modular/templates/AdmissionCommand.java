package dev.protocolia.modular;

import java.sql.SQLException;
import java.util.Map;
import java.util.Set;
import java.util.Collection;

public final class AdmissionCommand {
  private AdmissionCommand() {}
  public static final class Failure extends RuntimeException {
    public final int status;
    Failure(int status,String code){super(code);this.status=status;}
  }
  @FunctionalInterface public interface Query {
    String execute(String sql,String actor,String name,String section) throws SQLException;
  }
  public static Object execute(String subject,Collection<String> capabilities,String capability,
      String sql,boolean withdraw,Map<String,Object> input,Query query) {
    if(subject==null||subject.isBlank()||subject.length()>128)throw new Failure(401,"unauthenticated");
    if(capability==null||!capabilities.contains(capability))throw new Failure(403,"forbidden");
    if(input==null||!input.keySet().equals(Set.of("name","section"))||
       !(input.get("name") instanceof String name)||!name.matches("[A-Za-z]{1,4}[0-9]{3}[A-Za-z]?")||
       !(input.get("section") instanceof String section)||!section.matches("[0-9]{3}"))
      throw new Failure(400,"invalid_input");
    try {
      String state=query.execute(sql,subject,name,section);
      if(withdraw)return null;
      if(!Set.of("enrolled","waitlisted").contains(state==null?"":state))throw new Failure(500,"internal_error");
      return Map.of("course",Map.of("name",name,"section",section),"state",state);
    }catch(SQLException error){
      String message=error.getMessage()==null?"":error.getMessage().split("\\n",2)[0];
      if(message.startsWith("ERROR: "))message=message.substring(7);
      if("P0001".equals(error.getSQLState())&&Set.of("duplicate_course","credits_exceeded","schedule_conflict","capacity_exhausted").contains(message))
        throw new Failure(409,message);
      if("P0002".equals(error.getSQLState())&&Set.of("participant_not_found","resource_not_found","membership_not_found").contains(message))
        throw new Failure(404,"not_found");
      throw new Failure(500,"internal_error");
    }
  }
}
