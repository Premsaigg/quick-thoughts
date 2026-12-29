package app.quickthoughts;
import java.time.*;import java.util.*;import org.json.*;
public class T {
  static void eq(Object a,Object b){if(!Objects.equals(a,b))throw new AssertionError(a+" != "+b);}
  static List<String> log=new ArrayList<>();
  static String head(String id,String t){return "{\"id\":\""+id+"\",\"type\":\"heading_2\",\"heading_2\":{\"rich_text\":[{\"plain_text\":\""+t+"\"}]}}";}
  static String page(String id,String name){return "{\"id\":\""+id+"\",\"properties\":{\"Status\":{\"status\":{\"name\":\"In progress\"}},\"Priority\":{\"select\":null},\"Due date\":{\"date\":{\"start\":\"2026-12-24T23:30:00.000+05:30\"}},\"Projects\":{\"relation\":[{\"id\":\"p1\"}]},\"Task name\":{\"title\":[{\"plain_text\":\""+name+"\"}]},\"Summary\":{\"title\":[{\"plain_text\":\""+name+"\"}]}}}";}
  static JSONObject source(String id,String name,String props)throws Exception{return new JSONObject("{'id':'"+id+"','title':[{'plain_text':'"+name+"'}],'properties':{"+props+"}}");}
  static boolean tpl=false;
  static String kids="";static boolean found=false;static int empty=0;
  static String order(List<JSONObject> l){StringBuilder b=new StringBuilder();for(JSONObject q:l)b.append(b.length()==0?"":" ").append(q.optString("id")).append(q.optBoolean("now")?"*":"");return b.toString();}
  public static void main(String[] x)throws Exception{
    Http h=(m,p,b)->{log.add(m+" "+p+" "+b);
      if(p.startsWith("blocks/")&&m.equals("GET"))return new Http.Reply(200,"{\"results\":["+(empty-->0?"":kids)+"]}");
      if(p.endsWith("query"))return b.contains("equals\":\"")&&b.contains("timestamp")?new Http.Reply(200,"{\"results\":["+(found?page("old","N"):"")+"]}"):b.contains("start_cursor")?new Http.Reply(200,"{\"results\":["+page("t2","B")+"],\"has_more\":false}"):new Http.Reply(200,"{\"results\":["+page("t1","A")+"],\"has_more\":true,\"next_cursor\":\"c\"}");
      if(p.endsWith("templates"))return new Http.Reply(200,tpl?"{\"templates\":[{\"id\":\"x\",\"is_default\":true}]}":"{\"templates\":[]}");
      if(p.equals("pages/bad"))return new Http.Reply(404,"{}");
      return new Http.Reply(200,"{\"id\":\"new\"}");};
    JSONObject tb=Schema.base(source("tasks","Tasks","'Task name':{'type':'title','title':{}},'Status':{'type':'status','status':{'default_option':'Not started','options':[{'id':'1','name':'Not started'},{'id':'2','name':'In progress'},{'id':'3','name':'Done'},{'id':'4','name':'Dropped'}],'groups':[{'name':'To-do','option_ids':['1']},{'name':'In progress','option_ids':['2']},{'name':'Complete','option_ids':['3','4']}]}},'Due date':{'type':'date','date':{}},'Priority':{'type':'select','select':{'options':[{'name':'High'}]}},'Job':{'type':'relation','relation':{'data_source_id':'jobs'}},'Projects':{'type':'relation','relation':{'data_source_id':'projects'}}")),
      pb=Schema.base(source("projects","Projects","'Summary':{'type':'title','title':{}},'Status':{'type':'status','status':{'default_option':null,'options':[{'id':'2','name':'Active'},{'id':'3','name':'Paused'},{'id':'1','name':'Planned'},{'id':'4','name':'Archived'}],'groups':[{'name':'To-do','option_ids':['1']},{'name':'In progress','option_ids':['2','3']},{'name':'Complete','option_ids':['4']}]}}"));
    JSONObject none=new JSONObject(),tu=Schema.use(tb,"projects",none),pu=Schema.use(pb,"projects",none);
    eq(tu.getString("project"),"Projects");eq(tu.getString("due"),"Due date");eq(tu.getString("done"),"Done");eq(tu.getString("first"),"Not started");eq(tu.getString("parent"),"");eq(tu.getJSONArray("closed").toString(),"[\"Done\",\"Dropped\"]");
    eq(pu.getString("first"),"Planned");
    // an idea stands before the projects, and a new project never starts as one
    JSONObject iu=Schema.use(Schema.base(source("I","Projects","'Name':{'type':'title','title':{}},'Status':{'type':'status','status':{'options':[{'id':'0','name':'💡 Ideas'},{'id':'1','name':'Planned'},{'id':'2','name':'Active'},{'id':'3','name':'Completed'},{'id':'4','name':'Archived'}],'groups':[{'option_ids':['0','1']},{'option_ids':['2']},{'option_ids':['3','4']}]}}")),"",new JSONObject());
    eq(iu.getString("first"),"Planned");eq(iu.getJSONObject("stages").similar(new JSONObject("{'idea':'💡 Ideas','planned':'Planned','active':'Active','finished':'Completed','dropped':'Archived'}")),true);eq(Schema.stage(iu,"💡 Ideas")+Schema.stage(iu,"Planned")+Schema.old(iu,"💡 Ideas"),"ideaplannedfalse");
    // events: the day, the sign-up deadline, and what each status means
    JSONObject eb=Schema.base(source("events","Events","'Event':{'type':'title','title':{}},'Register by':{'type':'date','date':{}},'Date':{'type':'date','date':{}},'Status':{'type':'status','status':{'default_option':'Interested','options':[{'id':'1','name':'Interested'},{'id':'2','name':'Registered'},{'id':'3','name':'Skipped'},{'id':'4','name':'Attended'}],'groups':[{'option_ids':['1']},{'option_ids':['2']},{'option_ids':['3','4']}]}}")),eu=Schema.use(eb,"projects",none);
    eq(eu.getString("date")+eu.getString("by")+eu.getString("done"),"DateRegister byAttended");eq(Schema.guess(List.of(tb,pb,eb),"events"),"events");eq(Schema.guess(List.of(tb,pb,eb),"tasks"),"tasks");eq(Schema.guess(List.of(tb,pb),"events"),"");
    eq(Schema.event(eu,"Interested")+Schema.event(eu,"Registered")+Schema.event(eu,"Skipped")+Schema.event(eu,"Attended"),"maybeopenskipdone");
    // a project's four stages, whatever the database calls them
    eq(pu.getJSONObject("stages").similar(new JSONObject("{'planned':'Planned','active':'Active','paused':'Paused','finished':'Archived','dropped':'Archived'}")),true);eq(Schema.stage(pu,"Paused")+Schema.stage(pu,"Archived")+Schema.stage(pu,"Active")+Schema.stage(pu,""),"pausedfinishedactiveplanned");
    Notion n=new Notion(h,tu,pu,eu,1);
    eq(n.project(new JSONObject(),"Active").toString().contains("\"old\":false"),true);eq(n.project(new JSONObject(),"Paused").getBoolean("old"),true);eq(n.project(new JSONObject(),"Archived").getBoolean("old"),true);eq(n.project(new JSONObject(),"Planned").getInt("order"),1);
    // other names: a select as status, a parent task, a checkbox, and no guess between two likely ones
    JSONObject td=Schema.base(source("td","To-dos","'What':{'type':'title','title':{}},'State':{'type':'select','select':{'options':[{'name':'Open'},{'name':'Doing'},{'name':'Shipped'},{'name':'Not finished'}]}},'Made':{'type':'date','date':{}},'Deadline':{'type':'date','date':{}},'Importance':{'type':'select','select':{'options':[]}},'Area':{'type':'relation','relation':{'data_source_id':'areas'}},'Parent to-do':{'type':'relation','relation':{'data_source_id':'td'}},'Sub to-dos':{'type':'relation','relation':{'data_source_id':'td'}}")),
      ar=Schema.base(source("areas","Areas","'Name':{'type':'title','title':{}}")),ch=Schema.base(source("ch","Chores","'Name':{'type':'title','title':{}},'Done':{'type':'checkbox','checkbox':{}}"));
    JSONObject u=Schema.use(td,"areas",none);
    eq(u.getString("title")+u.getString("status")+u.getString("due")+u.getString("priority")+u.getString("project")+u.getString("parent")+u.getString("done")+u.getString("first"),"WhatStateDeadlineImportanceAreaParent to-doShippedOpen");eq(u.getJSONArray("closed").length(),1);
    eq(Schema.use(td,"areas",new JSONObject().put("due","Made")).getString("due"),"Made");eq(Schema.forTasks(ar),false);
    eq(Schema.guess(List.of(tb,pb,ar),"tasks"),"tasks");eq(Schema.guess(List.of(tb,pb,ar),"projects"),"projects");eq(Schema.guess(List.of(tb,td,pb),"tasks"),"");eq(Schema.guess(List.of(ar,ch),"tasks"),"");
    JSONObject tb2=new JSONObject(tb.toString()).put("id","t2").put("name","Old tasks");eq(Schema.guess(List.of(tb2,tb),"tasks"),"tasks");
    Notion m2=new Notion(h,u,Schema.use(ar,"areas",none),none,1);log.clear();m2.newTask("N","2026-12-25","a1","t9",1L,false);
    eq(new JSONObject(log.get(0).substring(11)).getJSONObject("properties").similar(new JSONObject("{'What':{'title':[{'type':'text','text':{'content':'N'}}]},'State':{'select':{'name':'Open'}},'Deadline':{'date':{'start':'2026-12-25'}},'Area':{'relation':[{'id':'a1'}]},'Parent to-do':{'relation':[{'id':'t9'}]}}")),true);
    log.clear();m2.newProject("P","",1L,false,"Asia/Kolkata");eq(log.get(1).contains("template"),false);tpl=true;log.clear();m2.newProject("P","",1L,false,"Asia/Kolkata");eq(log.get(1).contains("\"type\":\"default\""),true);
    // a template can bring its own status, so an idea's is set again after it
    kids=head("h","x");log.clear();m2.newProject("P","Idea",1L,false,"Asia/Kolkata");eq(log.get(1).contains("Idea")&&log.get(2).startsWith("GET blocks/")&&log.get(3).startsWith("PATCH pages/")&&log.get(3).contains("Idea"),true);kids="";
    Notion m3=new Notion(h,Schema.use(ch,"",none),none,none,1);log.clear();m3.setStatus("t","Done");m3.setStatus("t","Not started");eq(log.get(0).contains("\"checkbox\":true"),true);eq(log.get(1).contains("\"checkbox\":false"),true);m3.tasks();eq(log.get(2).contains("sorts"),false);
    log.clear();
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
    log.clear();eq(n.newTask("N","2026-12-25","p1","",1766580000000L,false),"new");eq(log.size(),1);
    found=true;log.clear();eq(n.newTask("N","","","",1766580000000L,true),"old");eq(log.size(),1);
    log.clear();n.setDue("t","");eq(log.get(0).contains("\"date\":null"),true);
    try{n.setDue("bad","");throw new AssertionError();}catch(Notion.Refused e){eq(e.later,false);}
    // Today: local days, then what comes first in the widget
    ZoneId z=ZoneId.of("Asia/Kolkata");LocalDate d=LocalDate.parse("2026-12-24");eq(Day.of("2026-12-23T20:00:00.000+00:00",z),d);
    JSONArray a=new JSONArray("[{'id':'1','due':'2026-12-24','priority':'Low'},{'id':'2','due':'2026-12-24','priority':'High'},{'id':'3','due':'','doing':true},{'id':'4','due':'2026-12-20'},{'id':'5','due':'2026-12-24','doneOn':'2026-12-24'},{'id':'6','due':'2026-12-20','doneOn':'2026-12-24'},{'id':'7','due':''}]");
    // Events: both sources in one list; the same one shows once, with Notion's id and the phone's time
    long day0=d.atStartOfDay(z).toInstant().toEpochMilli(),hr=3600000L,utc=d.atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli();
    JSONArray en=new JSONArray("[{'id':'n1','name':'Fair','start':'2026-12-23','end':'2026-12-25','state':'open'},{'id':'n2','name':'Lunch with Asha','start':'2026-12-24','state':'open'},{'id':'n3','name':'Maybe','start':'2026-12-24','state':'maybe','status':'Interested','by':'2026-12-25'},{'id':'n4','name':'Seen','start':'2026-12-24T09:00:00.000+05:30','state':'done'},{'id':'n5','name':'Far','start':'2027-01-09','state':'open'},{'id':'n6','name':'Late','start':'2026-12-24T19:30:00.000+00:00','state':'open','status':'Registered','by':'2026-12-25'}]"),
      ep=new JSONArray().put(new JSONObject().put("event","7").put("name","lunch with Asha ").put("begin",day0+13*hr).put("end",day0+14*hr)).put(new JSONObject().put("event","8").put("name","Standup").put("begin",day0+10*hr+30*60000L).put("end",day0+11*hr)).put(new JSONObject().put("event","8").put("name","Standup").put("begin",day0+34*hr).put("end",day0+35*hr)).put(new JSONObject().put("event","9").put("name","Holiday").put("begin",utc+24*hr).put("end",utc+48*hr).put("allDay",true));
    StringBuilder el=new StringBuilder();List<JSONObject> ev=Day.events(en,ep,new JSONObject("{'cal-8/2026-12-24':{}}"),d,z);for(JSONObject q:ev)el.append(q.getString("id")+" "+q.getString("day").substring(8)+" "+q.getString("time")+(q.getBoolean("done")?" x":"")+(q.getBoolean("last")?"":" more")+"|");
    eq(el.toString(),"n1 24 All day more|n4 24 9:00 am x|cal-8 24 10:30 am x|n2 24 1:00 pm|cal-9 25 All day|n6 25 1:00 am|");
    JSONArray pj=new JSONArray("[{'id':'p','name':'Trip'}]");
    a.put(new JSONObject("{'id':'8','name':'Bank','due':'2026-12-24T18:30:00.000+05:30','projects':['p']}")).put(new JSONObject("{'id':'9','due':'2026-12-24','parent':'2'}"));
    eq(order(Day.day(a,ev,pj,List.of(),day0+11*hr,z)),"8* n1 n2 2 9 1 3 4 5 6 n4 cal-8");JSONObject f=Day.day(a,ev,pj,List.of(),day0+11*hr,z).get(0);eq(f.getString("about"),"Due at 6:30 pm, for Trip");eq(f.getString("side"),"6:30 pm");
    eq(order(Day.day(a,ev,pj,List.of("8","2"),day0+11*hr,z)).split(" ")[0],"1*");eq(order(Day.day(a,ev,pj,List.of(),day0+13*hr-10*60000L,z)).split(" ")[0],"n2*");eq(order(Day.day(a,ev,pj,List.of(),day0+13*hr+11*60000L,z)).split(" ")[0],"8*");
    eq(order(Day.day(new JSONArray(),ev,pj,List.of(),day0+20*hr,z)),"n1 n2 n4 cal-8");eq(Day.turn(ev,day0+11*hr),day0+13*hr-15*60000L);eq(Day.turn(ev,day0+13*hr),day0+13*hr+10*60000L);
    eq(Day.closing(en,d.plusDays(1),d.plusDays(1),z).size(),1);eq(Day.closing(en,d,d,z).size(),0);
    // projects that need a look
    Instant at=Instant.parse("2026-12-24T10:00:00Z");JSONObject pr=new JSONObject("{'id':'p','stage':'active','edited':'2026-11-10T10:00:00.000Z'}");JSONArray pt=new JSONArray("[{'id':'1','projects':['p'],'edited':'2026-11-15T10:00:00.000Z'}]");
    eq(Day.look(pr,pt,true,none,at),"Quiet for 5 weeks");eq(Day.look(pr,pt,true,new JSONObject("{'p':'2026-12-20T10:00:00.000Z'}"),at),"");eq(Day.look(pr,new JSONArray(),true,none,at),"No next task");eq(Day.look(pr,new JSONArray(),false,none,at),"Quiet for 6 weeks");eq(Day.look(new JSONObject(pr.toString()).put("stage","planned"),pt,true,none,at),"");eq(Day.look(pr,new JSONArray("[{'id':'new-1','projects':['p']}]"),true,none,at),"");
    // the app's own brief
    JSONArray bt=new JSONArray("[{'id':'1','name':'Order shoes','due':'2026-12-24','priority':'Low'},{'id':'2','name':'Send the visa form','due':'2026-12-24','priority':'High'},{'id':'3','name':'Dentist','due':'2026-12-20'}]");
    JSONArray br=Brief.write(bt,ev,en,List.of(new JSONObject("{'id':'p','name':'Trip','look':'No next task'}")),d,z);StringBuilder bs=new StringBuilder();for(int i=0;i<br.length();i++)bs.append(Brief.words(br.getJSONArray(i))).append("\n");
    eq(bs.toString(),"Two things matter today: Send the visa form and Order shoes.\nAll day: Fair. You also have Seen at 9 am, Standup at 10:30 am and lunch with Asha at 1 pm. Dentist is overdue.\nComing up: Holiday tomorrow and Late tomorrow. Sign-up for Maybe closes tomorrow. Trip has no next task.\n".replace("lunch with","Lunch with"));
    eq(br.getJSONArray(0).getJSONObject(1).getString("id"),"2");
    eq(Brief.words(Brief.write(new JSONArray(),List.of(),new JSONArray(),List.of(),d,z).getJSONArray(0)),"A clear day. Nothing is due.");
    eq(String.join("|",Brief.opening(new JSONArray("[[{'t':'A calm Saturday. Do the '},{'t':'visa form'},{'t':' first.'}],[{'t':'Then rest.'}]]"))),"A calm Saturday.|Do the visa form first. Then rest.");eq(Brief.opening(new JSONArray("[[{'t':'Meet Dr. Rao at 5 p.m. today'}]]"))[0],"Meet Dr. Rao at 5 p.m. today");
    // a brief from Notion: the first line is its day, links and mentions keep their page, bold names something without one
    kids="{'id':'1','type':'paragraph','last_edited_time':'2026-12-24T01:15:00.000Z','paragraph':{'rich_text':[{'plain_text':'2026-12-24'}]}},{'id':'2','type':'paragraph','last_edited_time':'2026-12-24T01:15:00.000Z','paragraph':{'rich_text':[{'plain_text':'Do the ','href':null},{'plain_text':'visa form','href':'https://www.notion.so/0123456789abcdef0123456789abcdef'},{'plain_text':' or ','href':null},{'plain_text':'Trip','type':'mention','mention':{'type':'page','page':{'id':'pp'}},'href':'https://www.notion.so/ff'},{'plain_text':'Lunch','annotations':{'bold':true}}]}},{'id':'3','type':'paragraph','paragraph':{'rich_text':[]}}".replace('\'','"');
    eq(n.brief("B",z).similar(new JSONObject("{'day':'2026-12-24','paras':[[{'t':'Do the '},{'t':'visa form','id':'01234567-89ab-cdef-0123-456789abcdef'},{'t':' or '},{'t':'Trip','id':'pp'},{'t':'Lunch','named':true}]]}")),true);
    kids=kids.substring(kids.indexOf("{\"id\":\"2\""));eq(n.brief("B",z).getString("day"),"2026-12-24");
    // general notes: a heading for each day, the newest on top; the type stands before a sorted one, and a link after what it became
    String li="{'id':'%s','type':'bulleted_list_item','bulleted_list_item':{'rich_text':[%s]}}",tx="{'plain_text':'%s'}";LocalDate nd=LocalDate.of(2026,12,24);
    kids=(head("d1","Thursday, 24 December 2026")+","+String.format(li,"a",String.format(tx,"9:12 am")+","+String.format(tx," Call the plumber"))+","+String.format(li,"b","{'plain_text':'Task','annotations':{'bold':true}},"+String.format(tx," · 8:05 am Order shoes → ")+",{'plain_text':'Order running shoes','href':'https://app.notion.com/p/0123456789abcdef0123456789abcdef'}")+","+head("d2","Tuesday, 22 December")+","+String.format(li,"c",String.format(tx,"written by hand, see ")+",{'plain_text':'this','href':'https://example.com'}")).replace('\'','"');
    JSONArray jl=n.jots("N",nd);eq(jl.similar(new JSONArray("[{'day':'2026-12-24','type':'','time':'9:12 am','text':'Call the plumber','to':''},{'day':'2026-12-24','type':'Task','time':'8:05 am','text':'Order shoes','to':'01234567-89ab-cdef-0123-456789abcdef'},{'day':'2026-12-22','type':'','time':'','text':'written by hand, see this','to':''}]")),true);
    log.clear();n.addJot("N",nd,"9:12 am","Call the plumber",true);eq(log.size(),1);log.clear();n.addJot("N",nd,"9:30 am","Milk",false);eq(log.get(1).contains("\"id\":\"d1\"")&&!log.get(1).contains("heading_3"),true);
    log.clear();n.addJot("N",nd.minusDays(1),"9:30 pm","Late one",false);eq(log.get(1).contains("\"id\":\"b\"")&&log.get(1).contains("Wednesday, 23 December 2026"),true);log.clear();n.addJot("N",nd.plusDays(1),"9:30 pm","New day",false);eq(log.get(1).contains("\"type\":\"start\""),true);
    kids="";log.clear();n.addJot("N",nd,"9:30 pm","First",false);eq(log.get(1).contains("\"type\":\"start\"")&&log.get(1).contains("heading_3"),true);
    log.clear();n.setStage("p1","Paused");eq(log.get(0),"PATCH pages/p1 {\"properties\":{\"Status\":{\"status\":{\"name\":\"Paused\"}}}}");log.clear();n.setEvent("e1","Attended");eq(log.get(0).contains("Attended"),true);
    log.clear();n.events(d);eq(log.get(0).contains("\"or\"")&&log.get(0).contains("Register by"),true);log.clear();eq(n.finished().getString("p1"),"");eq(log.get(0).contains("last_edited_time"),true);
    System.out.println("notion ok");
  }
}
