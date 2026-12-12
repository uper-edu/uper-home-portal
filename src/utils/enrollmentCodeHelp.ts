export const enrollmentCodeHelpCopy={
 sent:['验证码已发送，请填写收到的6位验证码。','Code sent. Enter the 6-digit code from your email.','Kode terkirim. Masukkan kode 6 digit dari email Anda.'],
 resent:['已再次请求发送验证码，请使用最近收到的验证码。','A new code has been requested. Use the latest code you receive.','Kode baru telah diminta. Gunakan kode terbaru yang Anda terima.'],
 title:['没有收到验证码？','Didn’t receive a code?','Belum menerima kode?'],
 steps:['确认填写的邮箱地址无误后，搜索 uperedu.com，并检查垃圾邮件／推广邮件。若邮件被归为垃圾邮件，请标记“不是垃圾邮件”。',
  'Check your email address, search for uperedu.com, and check Spam or Promotions. If the email is in Spam, mark it as “Not spam”.',
  'Pastikan alamat email benar, cari uperedu.com, lalu periksa folder Spam atau Promosi. Jika email masuk Spam, tandai sebagai “Bukan spam”.'],
 still:['仍然收不到？','Still no code?','Masih belum menerima kode?'],
 help:['WhatsApp 排查验证码问题','Get code help on WhatsApp','Bantuan kode via WhatsApp'],
 message:['你好，我在报名时收不到邮箱验证码，已检查垃圾邮件和邮箱地址，请协助排查。',
  'Hello, I haven’t received my enrollment verification code. I’ve checked my email address and Spam folder. Please help.',
  'Halo, saya belum menerima kode verifikasi pendaftaran. Alamat email dan folder Spam sudah saya periksa. Mohon bantuannya.'],
} as const;
/** A confirmed send is counted once by challenge ID. Failed or unknown responses cannot unlock the support escalation. */
export function confirmedCodeSends(previous:{challengeId?:string;successfulSends?:number}|undefined,challengeId:string){
 const count=Number.isSafeInteger(previous?.successfulSends)&&previous!.successfulSends!>0?previous!.successfulSends!:previous?.challengeId?1:0;
 return previous?.challengeId===challengeId?count:Math.min(count+1,1000);
}
export function enrollmentCodeHelpHref(whatsappUrl:string,language:string){
 const url=new URL(whatsappUrl),index=language==='zh'?0:language==='id'?2:1;
 url.searchParams.set(url.pathname==='/go/whatsapp/website'?'message':'text',enrollmentCodeHelpCopy.message[index]);return url.toString();
}
