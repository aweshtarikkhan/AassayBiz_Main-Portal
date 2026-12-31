export function searchSchema(path:string,title:string,description:string) {
  const home="https://aassaybiz.com/";
  const url=home.slice(0,-1)+path;
  const org={"@type":"Organization","@id":home+"#organization",name:"Aassay Biz",url:home};
  const site={"@type":"WebSite","@id":home+"#website",name:"Aassay Biz",url:home,publisher:{"@id":org["@id"]}};
  const article=path.startsWith("/blog/");
  const page={"@type":article?"Article":path === "/contact" ? "ContactPage" : "WebPage",url,name:title,description,isPartOf:{"@id":site["@id"]},
    ...(article?{headline:title,publisher:{"@id":org["@id"]}}:{})};
  const extra=path==="/"?{"@type":"SoftwareApplication",name:"Aassay Biz",url,description,applicationCategory:"BusinessApplication",operatingSystem:"Web",publisher:{"@id":org["@id"]}}:
    {"@type":"BreadcrumbList",itemListElement:[["Home",home],...(article?[["Guides",home+"blog"]]:[]),[title,url]].map(([name,item],i)=>({"@type":"ListItem",position:i+1,name,item}))};
  return {"@context":"https://schema.org","@graph":[org,site,page,extra]};
}
