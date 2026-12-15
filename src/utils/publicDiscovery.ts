import type { SiteLanguage } from "./siteMetadata";
import { indonesianClassFormats as formatsId } from "./indonesianClassFormats";
import type { EnrollmentCourseIntroduction } from "./enrollmentCourseIntroduction";
export const publicCourseLevels = ["1", "2", "3", "4"] as const;
export type PublicCourseLevel = (typeof publicCourseLevels)[number];
export const coursePath = (level: string) => "/hsk/" + level;
export const publicCourseLevel = (path: string) =>
  /^\/hsk\/([1-4])$/.exec(path)?.[1] as PublicCourseLevel | undefined;
export const courseEnrollmentPath = (lang: SiteLanguage, level?: PublicCourseLevel) =>
  "/enrollment?lang=" + lang + (level ? "&level=" + level : "");
export type PublicCourse = {
  level: PublicCourseLevel;
  introduction: EnrollmentCourseIntroduction;
};
export const discoveryWords = {
  courses: [
    "Live online Mandarin courses",
    "Kursus Mandarin online langsung",
    "在线中文直播课程",
  ],
  intro: [
    "Learn Chinese with UPER. Explore HSK 1–4, compare class formats and choose a live online class that fits your goals.",
    "Belajar Mandarin bersama UPER. Pelajari HSK 1–4, bandingkan jenis kelas, dan pilih kelas online langsung sesuai tujuanmu.",
    "通过 UPER 学习中文，了解 HSK 1–4 课程与班型，选择适合学习目标的在线直播课程。",
  ],
  view: ["View classes and tuition", "Lihat kelas dan biaya", "查看班次与学费"],
  advice: ["Get course advice", "Konsultasi pilihan kelas", "咨询选课"],
  audience: ["Who this course is for", "Untuk siapa kelas ini", "适合谁学"],
  outcomes: ["Learning goals", "Tujuan pembelajaran", "学习目标"],
  topics: ["What you will learn", "Materi yang dipelajari", "学习内容"],
  practice: ["How you will practise", "Cara berlatih", "练习方式"],
  choose: ["Explore each HSK level", "Kenali setiap level HSK", "了解各级课程"],
  unavailable: [
    "Course information is temporarily unavailable. Please try again.",
    "Informasi kelas sementara tidak tersedia. Silakan coba lagi.",
    "课程信息暂时不可用，请重试。",
  ],
  chatTitle: [
    "Mandarin course advice",
    "Konsultasi kursus Mandarin",
    "中文课程咨询",
  ],
  chatIntro: [
    "Ask about HSK levels, live online classes, tuition and enrollment. AI support is available around the clock; human advisor availability is shown when you contact our team.",
    "Tanyakan level HSK, kelas online langsung, biaya, dan pendaftaran. Bantuan AI tersedia sepanjang waktu; ketersediaan konsultan ditampilkan saat menghubungi tim kami.",
    "咨询 HSK 级别、在线直播课程、学费与报名。AI 提供全天候支持；人工顾问的服务时间以联系入口显示为准。",
  ],
  start: [
    "Start or continue consultation",
    "Mulai atau lanjutkan konsultasi",
    "开始或继续咨询",
  ],
  assessment: [
    "Take a free HSK assessment",
    "Ikuti tes HSK gratis",
    "做免费 HSK 测评",
  ],
  chatPrivacy: [
    "Your conversation and assessment results stay in your personal consultation space. They are not published on this page.",
    "Percakapan dan hasil tes berada di ruang konsultasi pribadimu, tidak dipublikasikan di halaman ini.",
    "聊天与测评结果保留在个人咨询空间，不在本页公开。",
  ],
  formats: [
    "Standard classes, small groups and one-to-one options depend on the current offering. Check the class page for its teacher, schedule and exact tuition.",
    `Pilihan kelas meliputi ${formatsId.standard}, ${formatsId.small}, dan ${formatsId['one-on-one']}, tergantung ketersediaan. Lihat pengajar, jadwal, dan biaya tepatnya di halaman kelas.`,
    "标准班、小班与一对一以当前公开课程为准。教师、时间及准确学费请查看具体班次。",
  ],
  faq: ["Before you choose a class", "Sebelum memilih kelas", "选课前了解"],
  levelQuestion: [
    "Which HSK level should I choose?",
    "Level HSK mana yang cocok untuk saya?",
    "应该选择哪个 HSK 级别？",
  ],
  levelAnswer: [
    "Read the learning goals for each level. If you are unsure, use the free placement assessment or ask an advisor. An assessment offers a starting-level reference, not an official HSK certificate.",
    "Baca tujuan pembelajaran setiap level. Jika belum yakin, ikuti tes penempatan gratis atau tanyakan kepada konsultan. Hasilnya merupakan referensi level awal, bukan sertifikat HSK resmi.",
    "先查看各级课程目标。不确定时可以做免费分班参考测评或咨询顾问。测评用于参考学习起点，不是官方 HSK 证书。",
  ],
  priceQuestion: [
    "Where can I find schedules and prices?",
    "Di mana saya bisa melihat jadwal dan biaya?",
    "在哪里查看时间与价格？",
  ],
  priceAnswer: [
    "The enrollment page shows currently available classes and tuition. Details can change as enrollment opens or closes; confirm the current class details before applying.",
    "Halaman pendaftaran menampilkan kelas dan biaya yang tersedia saat ini. Informasi dapat berubah mengikuti pembukaan atau penutupan pendaftaran; periksa detail terkini sebelum mendaftar.",
    "报名页显示当前公开班次及学费，信息会随招生开放或截止变化，请在报名时核对最新班次详情。",
  ],
} as const;
export const discoveryText = (
  key: keyof typeof discoveryWords,
  lang: SiteLanguage,
) => discoveryWords[key][lang === "zh" ? 2 : lang === "id" ? 1 : 0];
// Only operational/identity parameters make a route private. Ad parameters are retained for the journey, never canonicalized.
export function privateDiscoveryRequest(path: string, params: URLSearchParams) {
  return (
    /^\/chat\//.test(path) ||
    path === "/consult" ||
    /^\/enrollment\//.test(path) ||
    ["order", "learnerPreview", "sales_ref"].some((key) => params.has(key)) ||
    (path === "/chat" &&
      ["conversation", "message", "session", "assessment", "consult_ref"].some(
        (key) => params.has(key),
      ))
  );
}
export function chatSessionUrl(search: string) {
  const params = new URLSearchParams(search);
  return "/chat/session" + (params.size ? "?" + params : "");
}
export function courseDiscoverySchema(
  course: PublicCourse,
  lang: SiteLanguage,
) {
  const description = course.introduction[lang]?.audience;
  return [
    {
      "@type": "Course",
      "@id":
        "https://uperedu.com" +
        coursePath(course.level) +
        "?lang=" +
        lang +
        "#course",
      name: "HSK " + course.level,
      description,
      courseCode: "HSK " + course.level,
      inLanguage: lang,
      provider: { "@id": "https://uperedu.com/#organization" },
    },
  ];
}
