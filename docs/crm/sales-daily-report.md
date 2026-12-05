# 销售日报 / Sales daily report / Laporan penjualan harian

入口：经营看板 → 销售日报。权限沿用经营看板与客户范围，不增加普通销售可见权限。日期按 Asia/Jakarta 的 `[00:00, 次日00:00)` 计算；查询截至、发生时间与原截止时刻采用浏览器当地时间显示。数据区自适应实际可见宽度，长口径说明保持可读行宽。

## 所选日期内的实际发生量

|指标|去重与时间来源|
|---|---|
|正式客户新增|未合并、非身份待核对的正式客户ID；客户创建时间。身份解除或合并不再次算新建。|
|报名提交|有效申请ID的创建时间；排除已被替代的申请。同一联系人不同申请分别计数。|

|新订单|订单ID与创建时间，覆盖官网、协助和员工建单。|
|新付款凭证|订单ID＋文件摘要，采用首次实际上传时间。同一文件重传不增加；另列涉及订单数。仅财务有权者可见。|
|首次足额核验|财务核验事务内创建的 `crm_payment_analytics` enrollment Purchase业务事实，采用原 `occurred_at`，不依赖Google／Meta发送状态。不使用邮件时间、更新时间或到账日期替代。按订单稳定键计一次；退款、转班与重复核验不增加。仅财务有权者可见。|

五项主业务发生量来自不同批次，是独立发生量，不能连接成转化漏斗。来源相同不等于同一客户或成交，不按姓名、电话猜测合并。

## 查询此刻的待处理事项

- 已提交未建单：保留原线索、商机与明确失败／未知结果；已有旧单重复不计入建单失败。
- 验证码未完成作为辅助诊断：仅统计实际请求后未完成者；未请求的游客不算邮箱积压。
- 首次联系：既有咨询首次联系要求的 open／overdue记录；只用原截止时间判断逾期，不新造SLA。
- 身份待核对：与邮箱未验证分开，既有联系限制保留。
- 待付款订单：现有有效订单状态；部分付款为其中子集，不相加，保留原付款期限。
- 待核款：沿用财务转账证据分组，包含补充凭证与旧别名匹配，不把每个文件都计为一笔转账；另列订单数。仅财务有权者可见。

等待时长是从已有进入时间至查询截至时间；没有可靠进入时刻显示未知，没有期限的不称为逾期。查看历史日期时，这里仍是当前积压，不冒充历史日终快照，各组可能重叠。

## 同批申请后续进展

以所选日期内有效提交的申请为同一分母，截至当前查询追踪身份可处理、关联订单和足额付款；邮箱另列辅助诊断。分母与“报名提交”一致；同一联系人多个有效申请分别计数。已观察24小时和仍在观察分开；无分母显示“—”。不混入GA访问、Meta接口接受或邮件发送量。

历史订单已付但缺少可靠首次足额时间：保留已付事实用于同批累计，显示时间缺口，不计入当日新增。不改造／回填历史，不补发转化、邮件或通知。独立历史CRM收款的到账时间不冒充足额核验时间，不混进报名订单日报。

## Lark与记录明细

新日报采用同口径的生成时快照，版本4，不含姓名、邮箱、手机、银行、凭证。既有规则、日期去重、启停、群地址、发送模式、权限不变。旧排队快照不被新口径解释。报表下钻仍校验当前权限，每页50条，总数不受页数限制。刷新和下钻重新读取并显示新的截至时间；不承诺跨请求冻结数据库。

English: Activity counts are independent, backlog is current (not historical end-of-day), and cohort rates share the submitted-application denominator. Financial business facts determine first full payment, irrespective of dispatch or mail delivery. Unknown historical payment times remain explicit. Details and counts honor current customer and finance access. New Lark digests snapshot the same definitions; existing schedules and old content are preserved.

Indonesia: Jumlah aktivitas bersifat independen, antrean adalah keadaan saat ini (bukan akhir hari historis), dan rasio kelompok memakai penyebut pengajuan yang sama. Fakta transaksi keuangan menentukan pelunasan pertama, tanpa bergantung pengiriman atau email. Waktu pembayaran historis yang tidak diketahui tetap dinyatakan. Detail dan jumlah mengikuti izin pelanggan dan keuangan. Ringkasan Lark baru memakai definisi yang sama; jadwal dan isi lama dipertahankan.

候补、课程偏好、一对一首次需求另列，按原始业务记录去重，重试回执别名不增加数量。新日报消息使用内容版本5；旧版本4快照不改写、不补发。
