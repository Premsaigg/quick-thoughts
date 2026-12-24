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
    Notion n=new Notion(h,tu,pu,1);
    eq(n.project("a","A","Active").toString().contains("\"old\":false"),true);eq(n.project("a","A","Paused").getBoolean("old"),true);eq(n.project("a","A","Archived").getBoolean("old"),true);eq(n.project("a","A","Planned").getInt("order"),1);
    // other names: a select as status, a parent task, a checkbox, and no guess between two likely ones
    JSONObject td=Schema.base(source("td","To-dos","'What':{'type':'title','title':{}},'State':{'type':'select','select':{'options':[{'name':'Open'},{'name':'Doing'},{'name':'Shipped'},{'name':'Not finished'}]}},'Made':{'type':'date','date':{}},'Deadline':{'type':'date','date':{}},'Importance':{'type':'select','select':{'options':[]}},'Area':{'type':'relation','relation':{'data_source_id':'areas'}},'Parent to-do':{'type':'relation','relation':{'data_source_id':'td'}},'Sub to-dos':{'type':'relation','relation':{'data_source_id':'td'}}")),
      ar=Schema.base(source("areas","Areas","'Name':{'type':'title','title':{}}")),ch=Schema.base(source("ch","Chores","'Name':{'type':'title','title':{}},'Done':{'type':'checkbox','checkbox':{}}"));
    JSONObject u=Schema.use(td,"areas",none);
    eq(u.getString("title")+u.getString("status")+u.getString("due")+u.getString("priority")+u.getString("project")+u.getString("parent")+u.getString("done")+u.getString("first"),"WhatStateDeadlineImportanceAreaParent to-doShippedOpen");eq(u.getJSONArray("closed").length(),1);
    eq(Schema.use(td,"areas",new JSONObject().put("due","Made")).getString("due"),"Made");eq(Schema.forTasks(ar),false);
    eq(Schema.guess(List.of(tb,pb,ar),true),"tasks");eq(Schema.guess(List.of(tb,pb,ar),false),"projects");eq(Schema.guess(List.of(tb,td,pb),true),"");eq(Schema.guess(List.of(ar,ch),true),"");
    JSONObject tb2=new JSONObject(tb.toString()).put("id","t2").put("name","Old tasks");eq(Schema.guess(List.of(tb2,tb),true),"tasks");
    Notion m2=new Notion(h,u,Schema.use(ar,"areas",none),1);log.clear();m2.newTask("N","2026-12-25","a1","t9",1L,false);
    eq(new JSONObject(log.get(0).substring(11)).getJSONObject("properties").similar(new JSONObject("{'What':{'title':[{'type':'text','text':{'content':'N'}}]},'State':{'select':{'name':'Open'}},'Deadline':{'date':{'start':'2026-12-25'}},'Area':{'relation':[{'id':'a1'}]},'Parent to-do':{'relation':[{'id':'t9'}]}}")),true);
    log.clear();m2.newProject("P",1L,false,"Asia/Kolkata");eq(log.get(1).contains("template"),false);tpl=true;log.clear();m2.newProject("P",1L,false,"Asia/Kolkata");eq(log.get(1).contains("\"type\":\"default\""),true);
    Notion m3=new Notion(h,Schema.use(ch,"",none),none,1);log.clear();m3.setStatus("t","Done");m3.setStatus("t","Not started");eq(log.get(0).contains("\"checkbox\":true"),true);eq(log.get(1).contains("\"checkbox\":false"),true);m3.tasks();eq(log.get(2).contains("sorts"),false);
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
    // Today: local days, priority, ticked ones last, never more than three
    ZoneId z=ZoneId.of("Asia/Kolkata");LocalDate d=LocalDate.parse("2026-12-24");eq(Day.of("2026-12-23T20:00:00.000+00:00",z),d);
    JSONArray a=new JSONArray("[{'id':'1','due':'2026-12-24','priority':'Low'},{'id':'2','due':'2026-12-24','priority':'High'},{'id':'3','due':'','doing':true},{'id':'4','due':'2026-12-20'},{'id':'5','due':'2026-12-24','doneOn':'2026-12-24'},{'id':'6','due':'2026-12-20','doneOn':'2026-12-24'},{'id':'7','due':''}]");
    StringBuilder o=new StringBuilder();for(JSONObject q:Day.tasks(a,d,z,3))o.append(q.getString("id"));eq(o.toString(),"213");eq(Day.overdue(a,d,z),1);
    System.out.println("notion ok");
  }
}
