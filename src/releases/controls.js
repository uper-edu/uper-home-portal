const search=document.querySelector('input[type=search]');
const entries=Array.from(document.querySelectorAll('.entry'));
function filterEntries(){
  const query=search.value.trim().toLowerCase();
  for(const entry of entries){
    entry.hidden=!`${entry.dataset.search} ${entry.textContent}`.toLowerCase().includes(query);
  }
  document.querySelector('#empty').hidden=entries.some(entry=>!entry.hidden);
}
search?.addEventListener('input',filterEntries);
for(const button of document.querySelectorAll('.actions button'))button.onclick=async()=>{
  const [copied,manual]={zh:['已复制','请手动复制'],en:['Copied','Copy manually'],id:['Disalin','Salin secara manual']}[document.documentElement.lang];
  const link=location.origin+location.pathname;
  const headings={en:'UPER Update',id:'Pembaruan UPER',zh:'UPER 系统更新'};
  const message=button.id==='link'?link:JSON.parse(button.dataset.notice).map(({locale,headline,brief,path})=>
    [`📢 ${headings[locale]} · ${headline}`,brief,new URL(path,'https://uperedu.com/releases/').href].join('\n\n')
  ).join('\n\n');
  const status=document.querySelector('output');
  try{
    await navigator.clipboard.writeText(message);
    status.textContent=copied;
  }catch{
    const field=document.createElement('textarea');
    field.readOnly=true;
    field.value=message;
    status.replaceChildren(manual,field);
    field.select();
  }
};
