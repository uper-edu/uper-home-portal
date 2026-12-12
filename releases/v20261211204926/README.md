# 咨询运营监控 · v20261211204926

基线 1b18b58e。各环境手工运行对应 sql/full.sql。执行前备份，确认 SELECT DATABASE()，在同一连接设置 @uper_expected_database 为核实的库名、@uper_expected_environment 为 dev、test 或 prod。须已安装统一咨询、WhatsApp计费和接待在线状态版本。应用启动只核对结构。

仅新增两张空表 consultation_monitor_calls、consultation_monitor_reviews 及一条幂等结构审计。执行后核对表和索引、重跑零新增审计。业务阈值沿用 portal_settings，通过现有权限保存。无需新增环境变量或外部配置。不回填历史。

回退到上一应用包，保留新增表和审计，旧版本无需读取它们。
