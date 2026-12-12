import {whatsAppReturnContext} from './publicWhatsAppEntry';
export type ChatWorkspaceAction = 'assessment' | 'assessment_result' | 'learning_profile';
export type ChatWorkspaceEntry = {action:ChatWorkspaceAction; language:'zh'|'en'|'id'};

export function chatWorkspaceEntry(action:unknown,language:unknown):ChatWorkspaceEntry|undefined {
  if (action!=='assessment'&&action!=='assessment_result'&&action!=='learning_profile') return;
  if (language!=='zh'&&language!=='en'&&language!=='id') return;
  return {action,language};
}

export function assessmentWorkspaceReply(entry:ChatWorkspaceEntry) {
  if(entry.action==='learning_profile')return;
  if(entry.action==='assessment_result')return {
    zh:'点下方按钮查看测评结果。如果还没有结果，可以从这里开始或继续测评。',
    en:'Use the button below to view your result. If you don’t have a result yet, you can start or resume the assessment here.',
    id:'Gunakan tombol di bawah untuk melihat hasil tes. Jika belum ada hasil, Anda bisa memulai atau melanjutkan tes dari sini.',
  }[entry.language];
  return {
    zh:'可以。点下方按钮即可打开免费的 HSK 摸底测评。',
    en:'Yes. Use the button below to open the free HSK placement assessment.',
    id:'Bisa. Gunakan tombol di bawah untuk membuka tes penempatan HSK gratis.',
  }[entry.language];
}

/** The URL selects an existing browser workspace, never a person, saved attempt or order. */
export function chatWorkspaceUrl(entry:ChatWorkspaceEntry) {
  return '/chat/session?'+new URLSearchParams({workspace:entry.action,lang:entry.language});
}
export function chatWorkspaceFromQuery(search:string,language:ChatWorkspaceEntry['language']) {
  const params=new URLSearchParams(search),actions=params.getAll('workspace');
  return actions.length===1?chatWorkspaceEntry(actions[0],language):undefined;
}

/** The return link selects the original API channel; it never grants a customer identity. */
export function chatWhatsAppReturnUrl(href:string,search:string) {
  const returning=whatsAppReturnContext(search);
  if(returning===undefined)return href;
  const url=new URL(href,'https://uperedu.com');
  if(url.pathname!=='/go/whatsapp/website')return href;
  url.searchParams.set('returnContext',returning);
  return url.pathname+url.search;
}
