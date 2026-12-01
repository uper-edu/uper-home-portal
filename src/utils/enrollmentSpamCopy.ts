type Copy = readonly [string, string, string];

// Enrollment mail rotates across several uperedu.com senders, so the hints name the domain, not one address.

/** Shown once a verification code has been sent and the learner is waiting for it. */
export const enrollmentCodeSentCopy: Copy = [
  '验证码已发送。几分钟内没收到的话，请检查垃圾邮件或推广邮件文件夹。',
  'Verification code sent. If it doesn’t arrive within a few minutes, check your Spam or Promotions folder.',
  'Kode verifikasi terkirim. Jika belum masuk dalam beberapa menit, periksa folder Spam atau Promosi.',
];

/** Appended where we promise to email the learner later. */
export const enrollmentSpamFolderCopy: Copy = [
  '如果收件箱里找不到我们的邮件，请检查垃圾邮件文件夹，并把来自 uperedu.com 的邮件标记为「不是垃圾邮件」。',
  'If you can’t find our emails in your inbox, check your Spam folder and mark mail from uperedu.com as “Not spam”.',
  'Jika email kami tidak ada di kotak masuk, periksa folder Spam dan tandai email dari uperedu.com sebagai “Bukan spam”.',
];

/** Notice text followed by the spam-folder hint, in one language-consistent sentence pair. */
export const withSpamFolderHint = (text: Copy): Copy => [
  text[0] + enrollmentSpamFolderCopy[0],
  text[1] + ' ' + enrollmentSpamFolderCopy[1],
  text[2] + ' ' + enrollmentSpamFolderCopy[2],
];
