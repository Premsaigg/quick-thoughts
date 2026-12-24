package app.quickthoughts;
import java.time.*;import java.util.*;import org.json.*;
public class T {
  static void eq(Object a,Object b){if(!Objects.equals(a,b))throw new AssertionError(a+" != "+b);}
  static List<String> log=new ArrayList<>();
  static String head(String id,String t){return "{\"id\":\""+id+"\",\"type\":\"heading_2\",\"heading_2\":{\"rich_text\":[{\"plain_text\":\""+t+"\"}]}}";}
  static String page(String id,String name){return "{\"id\":\""+id+"\",\"properties\":{\"Status\":{\"status\":{\"name\":\"In progress\"}},\"Priority\":{\"select\":null},\"Due date\":{\"date\":{\"start\":\"2026-12-24T23:30:00.000+05:30\"}},\"Projects\":{\"relation\":[{\"id\":\"p1\"}]},\"Task name\":{\"title\":[{\"plain_text\":\""+name+"\"}]},\"Summary\":{\"title\":[{\"plain_text\":\""+name+"\"}]}}}";}
  static String kids="";static boolean found=false;static int empty=0;
  public static void main(String[] x)throws Exception{
    Http h=(m,p,b)->{log.add(m+" "+p+" "+b);
      if(p.startsWith("blocks/")&&m.equals("GET"))return new Http.Reply(200,"{\"results\":["+(empty-->0?"":kids)+"]}");
      if(p.endsWith("query"))return b.contains("equals\":\"")&&b.contains("timestamp")?new Http.Reply(200,"{\"results\":["+(found?page("old","N"):"")+"]}"):b.contains("start_cursor")?new Http.Reply(200,"{\"results\":["+page("t2","B")+"],\"has_more\":false}"):new Http.Reply(200,"{\"results\":["+page("t1","A")+"],\"has_more\":true,\"next_cursor\":\"c\"}");
      if(p.equals("pages/bad"))return new Http.Reply(404,"{}");
      return new Http.Reply(200,"{\"id\":\"new\"}");};
    Notion n=new Notion(h,1);
    JSONArray t=n.tasks();eq(t.length(),2);eq(t.getJSONObject(1).getString("name"),"B");eq(t.getJSONObject(0).getJSONArray("projects").getString(0),"p1");
    // a note goes after the heading; the same note is not added twice on a retry
    kids=head("h0","Tasks")+","+head("h1","💭Thoughts")+",{\"id\":\"n\",\"type\":\"bulleted_list_item\",\"bulleted_list_item\":{\"rich_text\":[{\"plain_text\":\"24 Dec 2026, 5:11 pm\",\"annotations\":{\"bold\":true}},{\"plain_text\":\" Hi *there*\"}]}},"+head("h2","Artefacts");
    log.clear();n.addNote("P","24 Dec 2026, 6:00 pm","x".repeat(4000)+"\nend",false,false);
    JSONObject b=new JSONObject(log.get(1).substring("PATCH blocks/P/children ".length()));eq(b.getJSONObject("position").getJSONObject("after_block").getString("id"),"h1");eq(b.getJSONArray("children").getJSONObject(0).getJSONObject("bulleted_list_item").getJSONArray("rich_text").length(),4);
    log.clear();n.addNote("P","24 Dec 2026, 5:11 pm","Hi *there*",false,true);eq(log.size(),1);
    JSONArray notes=n.notes("P");eq(notes.length(),1);eq(notes.getJSONObject(0).getString("text"),"Hi *there*");eq(notes.getJSONObject(0).getString("when"),"24 Dec 2026, 5:11 pm");
    // a new page waits for its template; a page without the heading gets one
    empty=2;log.clear();n.addNote("P","w","t",true,false);eq(log.size(),4);
    kids="";log.clear();n.addNote("P","w","t",false,false);eq(log.get(1).contains("heading_2"),true);
    log.clear();eq(n.newTask("N","2026-12-25","p1",1e12>0?1766580000000L:0,false),"new");eq(log.size(),1);
    found=true;log.clear();eq(n.newTask("N","","",1766580000000L,true),"old");eq(log.size(),1);
    log.clear();n.setDue("t","");eq(log.get(0).contains("\"date\":null"),true);
    try{n.setDue("bad","");throw new AssertionError();}catch(Notion.Refused e){eq(e.later,false);}
    // Today: local days, priority, ticked ones last, never more than three
    ZoneId z=ZoneId.of("Asia/Kolkata");LocalDate d=LocalDate.parse("2026-12-24");eq(Day.of("2026-12-23T20:00:00.000+00:00",z),d);
    JSONArray a=new JSONArray("[{'id':'1','due':'2026-12-24','priority':'Low'},{'id':'2','due':'2026-12-24','priority':'High'},{'id':'3','due':'','status':'In progress'},{'id':'4','due':'2026-12-20'},{'id':'5','due':'2026-12-24','doneOn':'2026-12-24'},{'id':'6','due':'2026-12-20','doneOn':'2026-12-24'},{'id':'7','due':''}]");
    StringBuilder o=new StringBuilder();for(JSONObject q:Day.tasks(a,d,z,3))o.append(q.getString("id"));eq(o.toString(),"213");eq(Day.overdue(a,d,z),1);
    System.out.println("notion ok");
  }
}
