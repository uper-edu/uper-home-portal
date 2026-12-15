export const hskLanguage=(language:string)=>language.startsWith('zh')?'zh':language.startsWith('en')?'en':'id';

export const hskLearningTools = [
  { key: 'assessment', month: '2026-09', status: 'released' },
  { key: 'path', month: '2027-01', status: 'planned' },
  { key: 'tutor', month: '2027-04', status: 'planned' },
] as const;

export const hskGuide={
  zh:{
    title:"什么是 HSK？",
    intro:[
      "HSK（汉语水平考试）是一项面向母语非汉语者的国际标准化考试。申请中国高校或奖学金时，HSK 成绩可作为中文能力证明，也可在求职时供用人单位参考。",
      "从入门到进阶，学习者可以参照 HSK 各级的要求安排学习，并通过考试了解自己的进步。",
    ],
    history:"1984 年，北京语言学院（现北京语言大学）开始研制 HSK。1988 年，HSK 在北京首次举行。1992 年，中国正式将 HSK 确定为国家级标准化考试。",
    levelTitle:"了解各级课程",
    stages:["入门","中级"],
    levels:{
      1:"能用中文打招呼、说数字，并用简单的句子介绍自己。",
      2:"能用简单的中文购物、问路，也能聊时间和日常作息。",
      3:"能用较长的句子聊日常生活和简单的工作话题，也能读懂短文。",
      4:"能较流利地讨论更多话题，也能应对工作中的基本沟通。",
    },
    value:"HSK 证书有什么用？",
    proof:"高校和用人单位可以通过 HSK 证书了解你的中文水平。",
    uses:[
      ["申请高校和奖学金","许多中国高校和奖学金项目要求申请人提交达到一定级别的 HSK 成绩。具体要求因项目而异，请以目标项目的招生说明为准。"],
      ["展示中文沟通能力","求职时，HSK 成绩可以帮助用人单位了解你用中文进行日常对话和基本工作交流的能力。"],
      ["明确学习目标","从 HSK 1 到 HSK 4，逐级了解要掌握的内容，就能更清楚地安排下一步学习。"],
    ],
    trust:"课程体系与教学方法由北京语言大学（BLCU）研发。",
    strip:"标有“北语前教师”的班次由曾在北京语言大学任教的老师授课。",
    strengths:[
      ["具有北语背景的教学团队","团队中有多位曾在北语任教的老师。HSK 1 由印尼本土双语老师授课，HSK 2–4 由中国老师授课。"],
      ["分级课程与教学方法","北京语言大学研发了 UPER 的课程体系与教学方法。从 HSK 1 到 HSK 4，每一级都有明确的学习目标、课程内容和练习方式。"],
      ["HSK 教学与备考经验","团队有丰富的 HSK 教学与备考辅导经验。你会在课堂对话中练习词汇和语法，通过听说读写训练和模拟题熟悉考试要求。"],
    ],
    team:"认识教学与教研团队",
    teamNote:"具体授课教师请查看所选班次。",
    people:[
      ["牟世荣教授","在北京语言大学任教约 38 年，曾任该校副教授、汉语教学部副主任和汉语学院副院长。","Mou Shirong"],
      ["吴双教授","曾任北京语言大学副教授、硕士生导师，拥有 40 多年教学经验。","Wu Shuang"],
      ["刘冰老师","北京语言大学资深教师，拥有 20 多年国际中文教学经验，专注于中文教学和 HSK 备考辅导。","Liu Bing"],
      ["别红樱老师","在北京语言大学从事学术管理工作，参与中文课程体系及教材建设。","Bie Hongying"],
    ],
    banner:"北京语言大学研发了 UPER 的课程体系与教学方法。具有北语背景的老师将中文教学和 HSK 备考经验融入课程，帮助你从 HSK 1 到 HSK 4 逐步提高听说读写能力。",
  },
  id:{
    title:"Apa itu HSK?",
    intro:[
      "HSK (Hànyǔ Shuǐpíng Kǎoshì, 汉语水平考试) adalah ujian standar untuk mengukur kemampuan berbahasa Mandarin bagi penutur bahasa lain. Perguruan tinggi dan perusahaan dapat menggunakan hasil HSK sebagai acuan.",
      "HSK diambil dari huruf pertama tiga kata dalam ejaan pinyin. Hànyǔ (汉语) berarti bahasa Mandarin, shuǐpíng (水平) berarti tingkat kemampuan, dan kǎoshì (考试) berarti ujian.",
    ],
    history:"Pengembangan HSK dimulai pada 1984 di Beijing Language Institute, yang kini bernama Beijing Language and Culture University (BLCU). Ujian HSK pertama diadakan di Beijing pada 1988. Pada 1992, Tiongkok menetapkan HSK sebagai ujian standar nasional bagi penutur asing.",
    levelTitle:"Kenali setiap level HSK",
    stages:["Pemula","Menengah"],
    levels:{
      1:"Kamu bisa menyapa, menyebutkan angka, dan memperkenalkan diri dengan kalimat sederhana.",
      2:"Kamu bisa bercakap-cakap saat berbelanja, menanyakan arah, serta membicarakan waktu dan kegiatan sehari-hari.",
      3:"Kamu bisa membahas keseharian dan topik sederhana seputar pekerjaan dengan kalimat yang lebih panjang, serta memahami bacaan pendek.",
      4:"Kamu bisa berdiskusi tentang beragam topik dengan cukup lancar dan berkomunikasi dalam situasi sederhana di tempat kerja.",
    },
    value:"Apa manfaat sertifikat HSK?",
    proof:"Sertifikat HSK menunjukkan tingkat kemampuan bahasa Mandarinmu sehingga perguruan tinggi dan pemberi kerja lebih mudah menilainya.",
    uses:[
      ["Kuliah dan beasiswa","Banyak perguruan tinggi di Tiongkok dan program beasiswa mensyaratkan hasil HSK pada level tertentu. Periksa persyaratan program yang kamu tuju karena setiap program bisa memiliki ketentuan berbeda."],
      ["Peluang kerja","Saat melamar pekerjaan, kamu bisa menggunakan hasil HSK untuk menunjukkan kemampuan berkomunikasi dalam bahasa Mandarin, baik dalam percakapan sehari-hari maupun saat membahas hal-hal sederhana di tempat kerja."],
      ["Target belajar yang jelas","Dengan melihat apa yang dipelajari di setiap level, dari HSK 1 hingga HSK 4, kamu bisa menentukan target belajar berikutnya."],
    ],
    trust:"Beijing Language and Culture University (BLCU) mengembangkan kurikulum dan metode pengajaran UPER.",
    strip:"Label “Mantan Pengajar BLCU” berarti pengajar kelas tersebut pernah mengajar di BLCU.",
    strengths:[
      ["Pengajar berlatar belakang BLCU","Sejumlah pengajar kami pernah mengajar di BLCU. Di HSK 1, kamu belajar bersama pengajar dwibahasa asal Indonesia. Di HSK 2–4, kamu belajar bersama pengajar asal Tiongkok."],
      ["Kurikulum dari BLCU","BLCU mengembangkan kurikulum dan metode pengajaran UPER. Setiap tingkat dari HSK 1 hingga HSK 4 memiliki tujuan belajar, materi, dan latihan tersendiri."],
      ["Pengajaran dan persiapan ujian HSK","Tim kami berpengalaman mengajar kelas HSK dan membimbing siswa menghadapi ujian. Selain memakai kosakata dan tata bahasa dalam percakapan, kamu akan berlatih menyimak, berbicara, membaca, dan menulis serta mengerjakan contoh soal HSK."],
    ],
    team:"Kenali tim pengajar dan pengembang kurikulum",
    teamNote:"Informasi pengajar tersedia di detail kelas yang kamu pilih.",
    people:[
      ["Prof. Mou Shirong","Prof. Mou mengajar di BLCU selama sekitar 38 tahun. Beliau pernah menjadi profesor madya, wakil kepala Departemen Pengajaran Bahasa Mandarin, dan wakil dekan Fakultas Bahasa Mandarin.","牟世荣"],
      ["Prof. Wu Shuang","Prof. Wu telah mengajar selama lebih dari 40 tahun. Di BLCU, beliau pernah menjadi profesor madya dan membimbing mahasiswa magister.","吴双"],
      ["Liu Bing","Liu Bing adalah pengajar senior di BLCU dengan pengalaman lebih dari 20 tahun mengajar bahasa Mandarin kepada penutur asing. Beliau juga membimbing siswa dalam persiapan ujian HSK.","刘冰"],
      ["Bie Hongying","Bie Hongying menangani administrasi akademik di BLCU dan ikut menyusun kurikulum serta bahan ajar bahasa Mandarin.","别红樱"],
    ],
    banner:"BLCU mengembangkan kurikulum dan metode pengajaran UPER. Tim pengajar berlatar belakang BLCU berpengalaman mengajar bahasa Mandarin dan membimbing siswa menghadapi ujian HSK. Dari HSK 1 hingga HSK 4, kamu akan berlatih menyimak, berbicara, membaca, dan menulis.",
  },
  en:{
    title:"What is HSK?",
    intro:[
      "HSK is a standardized Chinese proficiency test for non-native speakers. Universities and employers use HSK levels as a common measure of Mandarin skills.",
      "HSK comes from the initials of 汉语水平考试: 汉语 (Hànyǔ) means Chinese, 水平 (Shuǐpíng) means proficiency and 考试 (Kǎoshì) means test.",
    ],
    history:"Development began in 1984 at Beijing Language Institute, now Beijing Language and Culture University (BLCU). The first public test took place in 1988. In 1992, HSK became a national standardized test in China.",
    levelTitle:"Explore the course levels",
    stages:["Beginner","Intermediate"],
    levels:{
      1:"Very basic. You can greet people, say numbers and introduce yourself in simple sentences.",
      2:"You can have simple everyday conversations about familiar topics such as shopping, time, directions and daily routines.",
      3:"You can handle everyday situations, start discussing simple work topics, use longer sentences and read short texts.",
      4:"You can discuss a wider range of topics with some fluency and handle basic workplace conversations.",
    },
    value:"Why is an HSK certificate useful?",
    proof:"An HSK certificate is clear, easy-to-understand proof of Mandarin proficiency. Universities and employers use HSK levels as a common benchmark.",
    uses:[
      ["Academic opportunities","Many Chinese universities and scholarship programs require a certain HSK level. Requirements vary by program, so check your target program’s requirements."],
      ["Career opportunities","Your HSK level helps employers assess your ability to communicate in Mandarin, from everyday conversations to basic workplace situations."],
      ["Clear learning goals","HSK 1 to 4 gives you a step-by-step path so you always know which level to aim for next."],
    ],
    trust:"Beijing Language and Culture University (BLCU) developed UPER’s curriculum and teaching methods.",
    strip:"The “Former BLCU instructor” label means the teacher previously taught at BLCU.",
    strengths:[
      ["Teachers with BLCU experience","Several of our teachers have taught at BLCU. At HSK 1, you’ll learn with bilingual teachers from Indonesia. At HSK 2–4, you’ll learn with teachers from China."],
      ["Curriculum developed by BLCU","BLCU developed UPER’s curriculum and teaching methods. Each level from HSK 1 to HSK 4 has its own learning goals, topics and exercises."],
      ["HSK teaching and exam preparation","Our teachers have years of experience preparing students for the HSK. You’ll use new vocabulary and grammar in conversation, practise listening, speaking, reading and writing, and work through sample exam questions."],
    ],
    team:"Meet our teaching and curriculum team",
    teamNote:"Check your chosen class to see who will teach it.",
    people:[
      ["Prof. Mou Shirong","Prof. Mou taught at BLCU for about 38 years, serving as associate professor, deputy director of the Chinese Language Teaching Department and vice dean of the College of Chinese Studies.","牟世荣"],
      ["Prof. Wu Shuang","Prof. Wu has over 40 years of teaching experience and was an associate professor and master’s supervisor at BLCU.","吴双"],
      ["Liu Bing","A senior teacher at BLCU, Liu Bing has taught Mandarin to speakers of other languages for over 20 years and helps students prepare for the HSK.","刘冰"],
      ["Bie Hongying","Bie Hongying works in academic administration at BLCU and has helped develop Mandarin curricula and teaching materials.","别红樱"],
    ],
    banner:"BLCU developed UPER’s curriculum and teaching methods. Our teachers with a BLCU background have experience teaching Mandarin and preparing students for the HSK. From HSK 1 to HSK 4, you’ll build your listening, speaking, reading and writing skills.",
  },
};
