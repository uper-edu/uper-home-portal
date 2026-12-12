export function consultationSubscriptionCopy(language:unknown,confirm:boolean){
 const lang=language==='zh'?'zh':language==='id'?'id':'en';
 const t=(zh:string,en:string,id:string)=>lang==='zh'?zh:lang==='id'?id:en;
 return {lang,title:confirm?t('确认UPER课程信息订阅','Confirm UPER course updates','Konfirmasi langganan informasi kursus UPER'):t('退订UPER课程信息','Unsubscribe from UPER course updates','Berhenti berlangganan informasi kursus UPER'),
  notice:t('只管理课程与活动邮件订阅，不会登录账号或开放历史订单。','This controls course and promotional emails only. It does not sign you in or open any order history.','Ini hanya mengatur langganan email kursus dan promosi. Tidak masuk ke akun atau membuka riwayat pesanan.'),
  action:confirm?t('确认订阅','Confirm subscription','Konfirmasi langganan'):t('退订','Unsubscribe','Berhenti berlangganan'),
  result:confirm?t('订阅已确认，您可以随时退订。','Subscription confirmed. You can unsubscribe at any time.','Langganan dikonfirmasi. Anda dapat berhenti kapan saja.'):t('已退订课程与活动邮件。','You have unsubscribed from course and promotional emails.','Anda sudah berhenti berlangganan email kursus dan promosi.')};
}
