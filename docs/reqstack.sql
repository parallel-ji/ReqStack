-- ReqStack 首次安装，适用于 MySQL 8.0 和 8.4。
-- 先选中目标数据库。仅在不存在 ReqStack 表时执行一次，已有实例请直接启动服务。
-- 不创建或切换数据库，不修改其他项目的表或 Prisma 迁移记录。
-- 导入后配置 .env，首次启动服务时自动创建管理员。
SET NAMES utf8mb4;

-- 本地用户账号
CREATE TABLE `reqstack_user` (
    `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '自增主键',
    `username` VARCHAR(191) NOT NULL COMMENT '唯一登录账号',
    `name` VARCHAR(191) NOT NULL COMMENT '用户显示名称',
    `email` VARCHAR(191) NULL COMMENT '联系邮箱，可用于外部登录身份匹配',
    `password` VARCHAR(191) NULL COMMENT 'bcrypt 密码哈希，外部登录自动开通账号可为空',
    `active` BOOLEAN NOT NULL DEFAULT true COMMENT '账号是否启用',
    `global` BOOLEAN NOT NULL DEFAULT false COMMENT '是否授权负责人访问全部板块及未分类需求',
    `session` INTEGER NOT NULL DEFAULT 1 COMMENT '会话版本号，递增后此前签发的 JWT 失效',

    UNIQUE INDEX `reqstack_user_username_key`(`username`),
    UNIQUE INDEX `reqstack_user_email_key`(`email`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COMMENT='本地用户账号';


-- 角色定义
CREATE TABLE `reqstack_role` (
    `code` VARCHAR(191) NOT NULL COMMENT '角色编码，系统内置编码不可变，自定义角色自动生成',
    `name` VARCHAR(191) NOT NULL COMMENT '角色名称，需唯一',
    `color` VARCHAR(191) NULL COMMENT '角色标签显示颜色，#RRGGBB',
    `sort` INTEGER NOT NULL DEFAULT 0 COMMENT '显示排序',
    `active` BOOLEAN NOT NULL DEFAULT true COMMENT '是否启用',
    `builtin` BOOLEAN NOT NULL DEFAULT false COMMENT '是否系统内置角色，内置角色不可删除',

    UNIQUE INDEX `reqstack_role_name_key`(`name`),
    PRIMARY KEY (`code`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COMMENT='角色定义';


-- 操作权限定义
CREATE TABLE `reqstack_permission` (
    `code` VARCHAR(191) NOT NULL COMMENT '权限编码，admin 系统管理、manage 需求管理、submit 提报、view_all 查看全需求池、handle_own 处理本人负责需求',

    PRIMARY KEY (`code`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COMMENT='操作权限定义';


-- 业务板块
CREATE TABLE `reqstack_business_domain` (
    `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '自增主键',
    `name` VARCHAR(191) NOT NULL COMMENT '业务板块名称，需唯一',
    `active` BOOLEAN NOT NULL DEFAULT true COMMENT '是否启用',

    UNIQUE INDEX `reqstack_business_domain_name_key`(`name`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COMMENT='业务板块';


-- 需求标签
CREATE TABLE `reqstack_tag` (
    `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '自增主键',
    `name` VARCHAR(191) NOT NULL COMMENT '标签名称，需唯一',
    `active` BOOLEAN NOT NULL DEFAULT true COMMENT '是否启用',

    UNIQUE INDEX `reqstack_tag_name_key`(`name`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COMMENT='需求标签';


-- 角色与用户关联
CREATE TABLE `reqstack_role_user` (
    `roleCode` VARCHAR(191) NOT NULL COMMENT '角色编码，关联 reqstack_role.code',
    `userId` BIGINT NOT NULL COMMENT '用户账号 ID，关联 reqstack_user.id',

    INDEX `reqstack_role_user_userId_idx`(`userId`),
    PRIMARY KEY (`roleCode`, `userId`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COMMENT='角色与用户关联';


-- 权限与角色关联
CREATE TABLE `reqstack_permission_role` (
    `permissionCode` VARCHAR(191) NOT NULL COMMENT '权限编码，关联 reqstack_permission.code',
    `roleCode` VARCHAR(191) NOT NULL COMMENT '角色编码，关联 reqstack_role.code',

    INDEX `reqstack_permission_role_roleCode_idx`(`roleCode`),
    PRIMARY KEY (`permissionCode`, `roleCode`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COMMENT='权限与角色关联';


-- 业务板块与用户授权关系
CREATE TABLE `reqstack_domain_user` (
    `domainId` BIGINT NOT NULL COMMENT '授权业务板块 ID，关联 reqstack_business_domain.id',
    `userId` BIGINT NOT NULL COMMENT '被授权用户账号 ID，关联 reqstack_user.id',

    INDEX `reqstack_domain_user_userId_idx`(`userId`),
    PRIMARY KEY (`domainId`, `userId`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COMMENT='业务板块与用户授权关系';


-- 需求与标签关联
CREATE TABLE `reqstack_requirement_tag` (
    `requirementId` BIGINT NOT NULL COMMENT '需求 ID，关联 reqstack_requirement.id',
    `tagId` BIGINT NOT NULL COMMENT '标签 ID，关联 reqstack_tag.id',

    INDEX `reqstack_requirement_tag_tagId_idx`(`tagId`),
    PRIMARY KEY (`requirementId`, `tagId`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COMMENT='需求与标签关联';


-- 业务字典项
CREATE TABLE `reqstack_dictionary_item` (
    `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '自增主键',
    `delivery` BOOLEAN NOT NULL DEFAULT false COMMENT '完成类型是否计入实际交付',
    `used` BOOLEAN NOT NULL DEFAULT false COMMENT '完成类型已用于历史办结记录',
    `kind` VARCHAR(191) NOT NULL COMMENT '字典类别，completion 完成类型、type 需求类型、priority 优先级、status 状态',
    `code` VARCHAR(191) NOT NULL COMMENT '类别内唯一的业务编码',
    `name` VARCHAR(191) NOT NULL COMMENT '类别内唯一的显示名称',
    `color` VARCHAR(191) NULL COMMENT '显示颜色，格式为 #RRGGBB，空值使用默认颜色',
    `sort` INTEGER NOT NULL DEFAULT 0 COMMENT '显示顺序，数值越小越靠前',
    `active` BOOLEAN NOT NULL DEFAULT true COMMENT '是否启用',

    UNIQUE INDEX `reqstack_dictionary_item_kind_code_key`(`kind`, `code`),
    UNIQUE INDEX `reqstack_dictionary_item_kind_name_key`(`kind`, `name`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COMMENT='业务字典项';


-- 工作台提醒配置
CREATE TABLE `reqstack_system_config` (
    `key` VARCHAR(191) NOT NULL COMMENT '配置项，soon 表示临期天数，stale 表示长期未跟进天数',
    `value` INTEGER NOT NULL COMMENT '提醒阈值，单位为自然日',

    PRIMARY KEY (`key`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COMMENT='工作台提醒配置';


-- 个人常用筛选条件
CREATE TABLE `reqstack_saved_filter` (
    `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '自增主键',
    `userId` BIGINT NOT NULL COMMENT '筛选条件所属账号 ID，关联 reqstack_user.id',
    `name` VARCHAR(191) NOT NULL COMMENT '当前用户下唯一的筛选名称',
    `criteria` JSON NOT NULL COMMENT '需求列表的查询参数，JSON 对象',

    UNIQUE INDEX `reqstack_saved_filter_userId_name_key`(`userId`, `name`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COMMENT='个人常用筛选条件';


-- 需求编号每日流水
CREATE TABLE `reqstack_requirement_sequence` (
    `day` VARCHAR(191) NOT NULL COMMENT '上海时区业务日期，格式 YYYYMMDD',
    `count` INTEGER NOT NULL COMMENT '当日已分配的最大流水号，支持批量预分配',

    PRIMARY KEY (`day`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COMMENT='需求编号每日流水';


-- 需求主表
CREATE TABLE `reqstack_requirement` (
    `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '自增主键',
    `reqNo` VARCHAR(191) NOT NULL COMMENT '唯一需求编号，格式 REQ-YYYYMMDD-当日流水号',
    `title` VARCHAR(300) NOT NULL COMMENT '需求标题，未填写时取原文首个有效文本行',
    `originalContent` LONGTEXT NOT NULL COMMENT '首次提报原文，保留供追溯和智能体解析',
    `description` TEXT NULL COMMENT '整理后的需求描述，与首次提报原文分开保存',
    `goal` TEXT NULL COMMENT '期望达成的业务目标',
    `remark` TEXT NULL COMMENT '人工补充备注',
    `domainId` BIGINT NULL COMMENT '所属业务板块 ID，关联 reqstack_business_domain.id，空值表示未分类',
    `type` VARCHAR(191) NULL COMMENT '需求类型编码，对应 reqstack_dictionary_item 中的 type 类别',
    `priority` VARCHAR(191) NOT NULL DEFAULT 'P2' COMMENT '优先级，P0 紧急、P1 高、P2 中、P3 低',
    `status` VARCHAR(191) NOT NULL DEFAULT 'PENDING' COMMENT '生命周期状态，PENDING 待跟进、IN_PROGRESS 跟进中、DONE 已完成',
    `isHeld` BOOLEAN NOT NULL DEFAULT false COMMENT '是否挂起，独立于主状态',
    `holdReason` TEXT NULL COMMENT '当前挂起原因',
    `completionType` VARCHAR(191) NULL COMMENT '办结类型编码',
    `completionName` VARCHAR(191) NULL COMMENT '完成时的类型名称',
    `countsAsDelivery` BOOLEAN NOT NULL DEFAULT false COMMENT '完成时是否计为实际交付',
    `source` VARCHAR(191) NOT NULL COMMENT '录入来源，MANUAL 人工、EXCEL 表格、BATCH 批量、AGENT 智能体、API 外部系统、DEMO 示例',
    `externalId` VARCHAR(191) NULL COMMENT '外部来源的需求标识，同一录入主体下唯一',
    `creator` VARCHAR(191) NOT NULL COMMENT '实际录入主体标识，由 reqstack_user 或 token 前缀及对应 ID 组成',
    `creatorName` VARCHAR(191) NOT NULL COMMENT '录入时的用户或调用方名称快照',
    `submitterId` BIGINT NULL COMMENT '实际提报人账号 ID，对应 reqstack_user.id，代录无账号人员时为空',
    `submitterName` VARCHAR(191) NULL COMMENT '实际提报人姓名快照，无账号时可直接填写',
    `ownerId` BIGINT NULL COMMENT '当前负责人账号 ID，对应 reqstack_user.id，空值表示待认领',
    `expectedOnlineDate` VARCHAR(191) NULL COMMENT '业务期望上线日期，格式 YYYY-MM-DD',
    `plannedOnlineDate` VARCHAR(191) NULL COMMENT '评估后的计划上线日期，格式 YYYY-MM-DD，优先用于交付提醒',
    `deliveredAt` DATETIME(3) NULL COMMENT '实际交付时间',
    `closedAt` DATETIME(3) NULL COMMENT '最近一次办结时间，重开后清空',
    `nextFollowUpAt` VARCHAR(191) NULL COMMENT '下次跟进日期，格式 YYYY-MM-DD，空值表示未安排',
    `lastFollowUpAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '最近人工跟进时间，初始为创建时间，智能体回写不更新',
    `businessFeedback` TEXT NULL COMMENT '负责人已发布的业务反馈',
    `feedbackAt` DATETIME(3) NULL COMMENT '最近一次反馈发布时间',
    `evaluationSummary` TEXT NULL COMMENT '正式评估结论',
    `workload` DOUBLE NULL COMMENT '预估工作量，单位为人天',
    `risk` VARCHAR(191) NULL COMMENT '风险等级，HIGH 高风险、MEDIUM 一般风险、NONE 无风险，空值表示未评估',
    `riskDesc` TEXT NULL COMMENT '风险描述和影响说明',
    `reason` TEXT NULL COMMENT '本次完成说明',
    `version` INTEGER NOT NULL DEFAULT 1 COMMENT '需求乐观锁版本，业务变更后递增',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '需求创建时间',
    `updatedAt` DATETIME(3) NOT NULL COMMENT '最近更新时间，由 Prisma 维护，用于增量同步',
    `deletedAt` DATETIME(3) NULL COMMENT '软删除时间，空值表示未删除',
    `deletedBy` VARCHAR(191) NULL COMMENT '执行软删除的操作主体标识',
    `nextStep` TEXT NULL COMMENT '当前下一步行动',

    UNIQUE INDEX `reqstack_requirement_reqNo_key`(`reqNo`),
    INDEX `reqstack_requirement_domainId_status_idx`(`domainId`, `status`),
    INDEX `reqstack_requirement_ownerId_status_idx`(`ownerId`, `status`),
    INDEX `reqstack_requirement_submitterId_idx`(`submitterId`),
    INDEX `reqstack_requirement_updatedAt_id_idx`(`updatedAt`, `id`),
    INDEX `reqstack_requirement_createdAt_idx`(`createdAt`),
    INDEX `reqstack_requirement_deletedAt_status_idx`(`deletedAt`, `status`),
    UNIQUE INDEX `reqstack_requirement_creator_externalId_key`(`creator`, `externalId`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COMMENT='需求主表';


-- 需求参与关系
CREATE TABLE `reqstack_requirement_participant` (
    `reqId` BIGINT NOT NULL COMMENT '需求 ID，关联 reqstack_requirement.id',
    `userId` BIGINT NOT NULL COMMENT '参与人账号 ID，关联 reqstack_user.id',
    `kind` VARCHAR(191) NOT NULL COMMENT '参与身份，collaborator 协同人、stakeholder 干系人',

    PRIMARY KEY (`reqId`, `userId`, `kind`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COMMENT='需求参与关系';


-- 需求操作历史
CREATE TABLE `reqstack_requirement_history` (
    `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '自增主键',
    `reqId` BIGINT NOT NULL COMMENT '需求 ID，关联 reqstack_requirement.id',
    `actor` VARCHAR(191) NOT NULL COMMENT '操作主体标识，由 reqstack_user 或 token 前缀及对应 ID 组成',
    `actorName` VARCHAR(191) NOT NULL COMMENT '操作时的用户或调用方名称快照',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '记录创建时间',
    `action` VARCHAR(191) NOT NULL COMMENT '操作名称或状态流转说明',
    `changes` JSON NOT NULL COMMENT '操作明细，包含变更前后值或本次操作的关联信息',

    INDEX `reqstack_requirement_history_reqId_createdAt_idx`(`reqId`, `createdAt`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COMMENT='需求操作历史';


-- 需求跟进记录
CREATE TABLE `reqstack_requirement_follow_up` (
    `occurredOn` VARCHAR(10) NOT NULL COMMENT '进展发生日期（上海时区）',
    `ownerAt` BIGINT NULL COMMENT '发生时负责人快照',
    `domainAt` BIGINT NULL COMMENT '发生时板块快照',
    `sharedAt` DATETIME(3) NULL COMMENT '负责人同步时间',
    `sharedBy` VARCHAR(191) NULL COMMENT '同步人账号',
    `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '自增主键',
    `reqId` BIGINT NOT NULL COMMENT '需求 ID，关联 reqstack_requirement.id',
    `actor` VARCHAR(191) NOT NULL COMMENT '操作主体标识，由 reqstack_user 或 token 前缀及对应 ID 组成',
    `actorName` VARCHAR(191) NOT NULL COMMENT '操作时的用户或调用方名称快照',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '记录创建时间',
    `content` TEXT NOT NULL COMMENT '本次沟通与跟进内容',
    `conclusion` TEXT NULL COMMENT '跟进结论',
    `nextStep` TEXT NULL COMMENT '下一步行动计划',
    `nextFollowUpAt` VARCHAR(191) NULL COMMENT '本次跟进约定的下次日期，格式 YYYY-MM-DD',

    INDEX `reqstack_requirement_follow_up_occurredOn_reqId_idx`(`occurredOn`, `reqId`),
    INDEX `reqstack_requirement_follow_up_reqId_createdAt_idx`(`reqId`, `createdAt`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COMMENT='需求跟进记录';


-- 站内信通知
CREATE TABLE `reqstack_notification` (
    `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '自增主键',
    `userId` BIGINT NOT NULL COMMENT '收件人账号 ID，关联 reqstack_user.id',
    `reqId` BIGINT NOT NULL COMMENT '需求 ID，关联 reqstack_requirement.id',
    `followUpId` BIGINT NOT NULL COMMENT '进展记录 ID，关联 reqstack_requirement_follow_up.id',
    `actor` VARCHAR(191) NOT NULL COMMENT '触发通知的操作主体标识',
    `actorName` VARCHAR(191) NOT NULL COMMENT '触发通知时的操作人名称快照',
    `readAt` DATETIME(3) NULL COMMENT '已读时间，空值表示未读',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '通知创建时间',

    INDEX `reqstack_notification_userId_readAt_createdAt_idx`(`userId`, `readAt`, `createdAt`),
    INDEX `reqstack_notification_reqId_idx`(`reqId`),
    INDEX `reqstack_notification_followUpId_idx`(`followUpId`),
    UNIQUE INDEX `reqstack_notification_userId_followUpId_key`(`userId`, `followUpId`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COMMENT='站内信通知';


-- 智能体分析结果及人工采纳记录
CREATE TABLE `reqstack_requirement_agent_result` (
    `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '自增主键',
    `reqId` BIGINT NOT NULL COMMENT '需求 ID，关联 reqstack_requirement.id',
    `actor` VARCHAR(191) NOT NULL COMMENT '操作主体标识，由 reqstack_user 或 token 前缀及对应 ID 组成',
    `actorName` VARCHAR(191) NOT NULL COMMENT '操作时的用户或调用方名称快照',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '记录创建时间',
    `analysisId` VARCHAR(191) NOT NULL COMMENT '调用方的分析任务标识，在同一需求和调用方下唯一',
    `sourceVersion` INTEGER NOT NULL COMMENT '分析时读取的需求版本号，用于识别过期建议',
    `sourceDomain` BIGINT NULL COMMENT '生成内部评估时授权的业务板块',
    `business` JSON NULL COMMENT '独立业务会话的可共享输出',
    `payload` JSON NOT NULL COMMENT '智能体回写的完整结构化分析结果，含协议版本、风险和建议等',
    `adopted` JSON NULL COMMENT '已人工采纳的需求字段名数组，空值表示尚未采纳',

    INDEX `reqstack_requirement_agent_result_reqId_createdAt_idx`(`reqId`, `createdAt`),
    UNIQUE INDEX `reqstack_requirement_agent_result_reqId_actor_analysisId_key`(`reqId`, `actor`, `analysisId`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COMMENT='智能体分析结果及人工采纳记录';


-- 需求关联研发工单
CREATE TABLE `reqstack_requirement_external_link` (
    `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '自增主键',
    `reqId` BIGINT NOT NULL COMMENT '需求 ID，关联 reqstack_requirement.id',
    `actor` VARCHAR(191) NOT NULL COMMENT '操作主体标识，由 reqstack_user 或 token 前缀及对应 ID 组成',
    `actorName` VARCHAR(191) NOT NULL COMMENT '操作时的用户或调用方名称快照',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '记录创建时间',
    `ticket` VARCHAR(191) NOT NULL COMMENT '外部研发工单编号',
    `url` TEXT NOT NULL COMMENT '外部工单的 HTTP 或 HTTPS 地址',

    INDEX `reqstack_requirement_external_link_reqId_createdAt_idx`(`reqId`, `createdAt`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COMMENT='需求关联研发工单';


-- 需求附件元数据
CREATE TABLE `reqstack_requirement_attachment` (
    `followUpId` BIGINT NULL COMMENT '所属进展编号',
    `audience` VARCHAR(191) NOT NULL DEFAULT 'INTERNAL' COMMENT '附件范围 INTERNAL 内部、BUSINESS 业务资料',
    `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '自增主键',
    `reqId` BIGINT NOT NULL COMMENT '需求 ID，关联 reqstack_requirement.id',
    `actor` VARCHAR(191) NOT NULL COMMENT '操作主体标识，由 reqstack_user 或 token 前缀及对应 ID 组成',
    `actorName` VARCHAR(191) NOT NULL COMMENT '操作时的用户或调用方名称快照',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '记录创建时间',
    `filename` VARCHAR(191) NOT NULL COMMENT '上传时的原始文件名',
    `storageKey` VARCHAR(191) NOT NULL COMMENT '附件在存储目录中的唯一随机文件名',
    `size` INTEGER NOT NULL COMMENT '文件大小，单位为字节',
    `deletedAt` DATETIME(3) NULL COMMENT '软删除时间，空值表示未删除',

    UNIQUE INDEX `reqstack_requirement_attachment_storageKey_key`(`storageKey`),
    INDEX `reqstack_requirement_attachment_followUpId_idx`(`followUpId`),
    INDEX `reqstack_requirement_attachment_reqId_createdAt_idx`(`reqId`, `createdAt`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COMMENT='需求附件元数据';


-- 外部系统与智能体调用凭证
CREATE TABLE `reqstack_api_token` (
    `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '自增主键',
    `name` VARCHAR(191) NOT NULL COMMENT '密钥名称，用于标识调用方',
    `digest` VARCHAR(191) NOT NULL COMMENT 'API 密钥的 SHA-256 摘要，不保存明文',
    `scopes` JSON NOT NULL COMMENT '接口权限数组，可选 read、create、analyze、link、attach、export',
    `domains` JSON NOT NULL COMMENT '授权业务板块 ID 的字符串数组',
    `global` BOOLEAN NOT NULL COMMENT '是否允许访问全部板块及未分类需求',
    `expiresAt` DATETIME(3) NOT NULL COMMENT '密钥失效时间',
    `active` BOOLEAN NOT NULL DEFAULT true COMMENT '密钥是否启用，停用后立即失效',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '密钥创建时间',

    UNIQUE INDEX `reqstack_api_token_digest_key`(`digest`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COMMENT='外部系统与智能体调用凭证';


-- 接口访问日志
CREATE TABLE `reqstack_api_request_log` (
    `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '自增主键',
    `requestId` VARCHAR(191) NOT NULL COMMENT '请求追踪编号，对应响应中的 requestId',
    `actor` VARCHAR(191) NULL COMMENT '用户或调用方标识，未识别身份时为空',
    `method` VARCHAR(191) NOT NULL COMMENT 'HTTP 请求方法',
    `path` TEXT NOT NULL COMMENT '请求路径，不含查询参数',
    `status` INTEGER NOT NULL COMMENT 'HTTP 响应状态码',
    `duration` INTEGER NOT NULL COMMENT '服务端请求处理耗时，单位为毫秒',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '请求日志写入时间',

    UNIQUE INDEX `reqstack_api_request_log_requestId_key`(`requestId`),
    INDEX `reqstack_api_request_log_createdAt_idx`(`createdAt`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COMMENT='接口访问日志';


-- 接口幂等请求记录
CREATE TABLE `reqstack_idempotency` (
    `key` VARCHAR(191) NOT NULL COMMENT '调用主体、操作和幂等键组合后的 SHA-256 摘要',
    `digest` VARCHAR(191) NOT NULL COMMENT '请求正文的 SHA-256 摘要，用于识别相同幂等键下的不同请求',
    `result` JSON NOT NULL COMMENT '首次成功处理的 JSON 结果，用于重复请求回放',

    PRIMARY KEY (`key`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COMMENT='接口幂等请求记录';


-- AI 分析全局设置
CREATE TABLE `reqstack_ai_settings` (
    `id` INTEGER NOT NULL COMMENT '单例配置主键',
    `enabled` BOOLEAN NOT NULL COMMENT '是否启用 AI 分析',
    `autoAnalyze` BOOLEAN NOT NULL COMMENT '手动新建需求后是否自动触发分析',
    `timeoutSeconds` INTEGER NOT NULL COMMENT '每个分析场景的超时秒数',
    `updatedAt` DATETIME(3) NOT NULL COMMENT '最近修改时间',

    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COMMENT='AI 分析全局设置';


-- 模型服务商配置
CREATE TABLE `reqstack_ai_provider` (
    `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '自增主键',
    `type` VARCHAR(191) NOT NULL COMMENT '模型服务商协议类型，OPENAI 或 BAILIAN',
    `name` VARCHAR(191) NOT NULL COMMENT '服务商显示名称，需唯一',
    `enabled` BOOLEAN NOT NULL DEFAULT false COMMENT '是否可用于分析任务',
    `config` JSON NOT NULL COMMENT '服务商连接配置，包含服务地址和 JSON 模式',
    `secret` TEXT NULL COMMENT '加密后的服务商 API Key',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    `updatedAt` DATETIME(3) NOT NULL COMMENT '最近修改时间',

    UNIQUE INDEX `reqstack_ai_provider_name_key`(`name`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COMMENT='模型服务商配置';


-- 需求 AI 分析任务
CREATE TABLE `reqstack_requirement_ai_task` (
    `plan` JSON NULL COMMENT '入队时的场景配置快照',
    `id` VARCHAR(36) NOT NULL COMMENT '分析批次 UUID',
    `reqId` BIGINT NOT NULL COMMENT '所属需求 ID，关联 reqstack_requirement.id',
    `activeReqId` BIGINT NULL COMMENT '活动任务互斥键，终态释放',
    `providerId` BIGINT NULL COMMENT '任务创建时的业务分析模型服务商 ID，关联 reqstack_ai_provider.id',
    `actor` VARCHAR(191) NOT NULL COMMENT '发起者标识',
    `sourceVersion` INTEGER NOT NULL COMMENT '分析时的需求版本',
    `state` VARCHAR(191) NOT NULL COMMENT '排队、运行、成功、部分成功或失败',
    `error` VARCHAR(191) NULL COMMENT '经脱敏的失败原因',
    `runs` JSON NULL COMMENT '模型调用追踪信息，包含响应编号与用量，不含密钥及正文',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '提交时间',
    `updatedAt` DATETIME(3) NOT NULL COMMENT '状态变更时间',

    UNIQUE INDEX `reqstack_requirement_ai_task_activeReqId_key`(`activeReqId`),
    INDEX `reqstack_requirement_ai_task_reqId_createdAt_idx`(`reqId`, `createdAt`),
    INDEX `reqstack_requirement_ai_task_state_updatedAt_idx`(`state`, `updatedAt`),
    INDEX `reqstack_requirement_ai_task_providerId_idx`(`providerId`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COMMENT='需求 AI 分析任务';


-- 登录方式全局设置
CREATE TABLE `reqstack_auth_settings` (
    `id` INTEGER NOT NULL COMMENT '单例配置主键',
    `localEnabled` BOOLEAN NOT NULL DEFAULT true COMMENT '是否允许本地账号密码登录',
    `updatedAt` DATETIME(3) NOT NULL COMMENT '最近修改时间',

    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COMMENT='登录方式全局设置';


-- 外部登录身份提供方
CREATE TABLE `reqstack_auth_provider` (
    `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '自增主键',
    `type` VARCHAR(191) NOT NULL COMMENT '外部登录适配器类型，OAUTH2 或 OIDC',
    `name` VARCHAR(191) NOT NULL COMMENT '显示名称，需唯一',
    `enabled` BOOLEAN NOT NULL DEFAULT false COMMENT '是否在登录页启用',
    `sort` INTEGER NOT NULL DEFAULT 0 COMMENT '登录页排序',
    `config` JSON NOT NULL COMMENT '非密钥配置，包含端点和字段映射等',
    `secret` TEXT NULL COMMENT '加密后的客户端密钥',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    `updatedAt` DATETIME(3) NOT NULL COMMENT '最近修改时间',

    UNIQUE INDEX `reqstack_auth_provider_name_key`(`name`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COMMENT='外部登录身份提供方';


-- 用户与外部登录身份绑定
CREATE TABLE `reqstack_user_identity` (
    `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '自增主键',
    `userId` BIGINT NOT NULL COMMENT '本地用户账号 ID，关联 reqstack_user.id',
    `providerId` BIGINT NOT NULL COMMENT '外部登录方式 ID，关联 reqstack_auth_provider.id',
    `subject` VARCHAR(191) NOT NULL COMMENT '外部身份唯一标识',
    `email` VARCHAR(191) NULL COMMENT '最近一次登录邮箱',
    `lastLoginAt` DATETIME(3) NULL COMMENT '最近一次外部登录时间',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '绑定创建时间',

    UNIQUE INDEX `reqstack_user_identity_providerId_subject_key`(`providerId`, `subject`),
    UNIQUE INDEX `reqstack_user_identity_userId_providerId_key`(`userId`, `providerId`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COMMENT='用户与外部登录身份绑定';


-- 进行中的外部登录请求
CREATE TABLE `reqstack_auth_request` (
    `stateDigest` VARCHAR(191) NOT NULL COMMENT 'state 的摘要，一次性消费',
    `providerId` BIGINT NOT NULL COMMENT '外部登录方式 ID，关联 reqstack_auth_provider.id',
    `nonce` VARCHAR(191) NULL COMMENT 'OIDC nonce',
    `verifier` VARCHAR(191) NOT NULL COMMENT 'PKCE verifier',
    `returnTo` VARCHAR(500) NULL COMMENT '登录成功后的站内返回地址',
    `expiresAt` DATETIME(3) NOT NULL COMMENT '过期时间',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',

    INDEX `reqstack_auth_request_expiresAt_idx`(`expiresAt`),
    PRIMARY KEY (`stateDigest`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COMMENT='进行中的外部登录请求';


-- 外部登录一次性票据
CREATE TABLE `reqstack_login_ticket` (
    `digest` VARCHAR(191) NOT NULL COMMENT '一次性登录票据摘要',
    `userId` BIGINT NOT NULL COMMENT '本地用户账号 ID，关联 reqstack_user.id',
    `providerId` BIGINT NULL COMMENT '来源外部登录方式 ID，本地登录为空',
    `expiresAt` DATETIME(3) NOT NULL COMMENT '票据过期时间',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',

    INDEX `reqstack_login_ticket_expiresAt_idx`(`expiresAt`),
    INDEX `reqstack_login_ticket_userId_idx`(`userId`),
    PRIMARY KEY (`digest`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COMMENT='外部登录换取本地会话的一次性票据';


-- 模型目录
CREATE TABLE `reqstack_ai_model` (
    `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '自增主键',
    `providerId` BIGINT NOT NULL COMMENT '所属模型服务商编号',
    `modelKey` VARCHAR(100) NOT NULL COMMENT '模型调用标识',
    `name` VARCHAR(191) NOT NULL COMMENT '展示名或工具名',
    `supportsTools` BOOLEAN NOT NULL DEFAULT false COMMENT '是否支持工具调用',
    `enabled` BOOLEAN NOT NULL DEFAULT true COMMENT '是否启用',
    `revision` INTEGER NOT NULL DEFAULT 1 COMMENT '配置版本',

    UNIQUE INDEX `reqstack_ai_model_providerId_modelKey_key`(`providerId`, `modelKey`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COMMENT='模型目录';


-- 独立智能体
CREATE TABLE `reqstack_ai_agent` (
    `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '自增主键',
    `name` VARCHAR(191) NOT NULL COMMENT '展示名或工具名',
    `modelId` BIGINT NOT NULL COMMENT '模型编号',
    `instruction` TEXT NOT NULL COMMENT '管理员补充提示词',
    `maxTurns` INTEGER NOT NULL DEFAULT 6 COMMENT '单次分析最多模型轮次',
    `maxCalls` INTEGER NOT NULL DEFAULT 8 COMMENT '单次分析最多工具调用次数',
    `enabled` BOOLEAN NOT NULL DEFAULT true COMMENT '是否启用',
    `revision` INTEGER NOT NULL DEFAULT 1 COMMENT '配置版本',

    UNIQUE INDEX `reqstack_ai_agent_name_key`(`name`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COMMENT='独立智能体';


-- 业务场景绑定
CREATE TABLE `reqstack_ai_scene_binding` (
    `scene` VARCHAR(191) NOT NULL COMMENT '业务分析或内部评估场景',
    `agentId` BIGINT NOT NULL COMMENT '智能体编号',
    `enabled` BOOLEAN NOT NULL DEFAULT true COMMENT '是否启用',
    `revision` INTEGER NOT NULL DEFAULT 1 COMMENT '配置版本',

    PRIMARY KEY (`scene`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COMMENT='业务场景绑定';


-- 智能体授权工具
CREATE TABLE `reqstack_ai_agent_tool` (
    `agentId` BIGINT NOT NULL COMMENT '智能体编号',
    `toolId` BIGINT NOT NULL COMMENT '工具编号',

    PRIMARY KEY (`agentId`, `toolId`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COMMENT='智能体授权工具';


-- 外部工具连接
CREATE TABLE `reqstack_ai_mcp_server` (
    `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '自增主键',
    `name` VARCHAR(191) NOT NULL COMMENT '展示名或工具名',
    `endpoint` VARCHAR(512) NOT NULL COMMENT '服务地址',
    `authType` VARCHAR(191) NOT NULL COMMENT '认证方式',
    `authHeader` VARCHAR(191) NULL COMMENT '认证请求头名称',
    `secret` TEXT NULL COMMENT '加密凭据',
    `enabled` BOOLEAN NOT NULL DEFAULT true COMMENT '是否启用',
    `revision` INTEGER NOT NULL DEFAULT 1 COMMENT '配置版本',
    `lastCheckAt` DATETIME(3) NULL COMMENT '最近连接成功时间',

    UNIQUE INDEX `reqstack_ai_mcp_server_name_key`(`name`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COMMENT='外部工具连接';


-- 插件工具目录
CREATE TABLE `reqstack_ai_tool` (
    `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '自增主键',
    `toolKey` VARCHAR(191) NOT NULL COMMENT '唯一工具标识',
    `name` VARCHAR(191) NOT NULL COMMENT '展示名或工具名',
    `description` TEXT NOT NULL COMMENT '工具说明',
    `serverId` BIGINT NULL COMMENT '外部服务编号，内置工具为空',
    `inputSchema` JSON NOT NULL COMMENT '参数结构',
    `schemaHash` VARCHAR(191) NOT NULL COMMENT '工具定义摘要',
    `effect` VARCHAR(191) NOT NULL COMMENT '读写性质',
    `permission` VARCHAR(191) NOT NULL COMMENT '绑定业务权限',
    `scenes` JSON NOT NULL COMMENT '允许使用的场景',
    `domains` JSON NOT NULL COMMENT '可访问的业务板块编号',
    `enabled` BOOLEAN NOT NULL DEFAULT false COMMENT '是否启用',
    `available` BOOLEAN NOT NULL DEFAULT true COMMENT '工具是否仍存在',
    `revision` INTEGER NOT NULL DEFAULT 1 COMMENT '配置版本',

    UNIQUE INDEX `reqstack_ai_tool_toolKey_key`(`toolKey`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COMMENT='插件工具目录';


-- 场景运行记录
CREATE TABLE `reqstack_ai_run` (
    `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '自增主键',
    `taskId` VARCHAR(36) NULL COMMENT '分析任务编号，试运行为空',
    `scene` VARCHAR(191) NOT NULL COMMENT '业务分析或内部评估场景',
    `actor` VARCHAR(191) NOT NULL COMMENT '操作人标识',
    `agentId` BIGINT NOT NULL COMMENT '智能体编号',
    `modelId` BIGINT NOT NULL COMMENT '模型编号',
    `snapshot` JSON NOT NULL COMMENT '场景配置快照，不含密钥',
    `state` VARCHAR(191) NOT NULL COMMENT '执行状态',
    `durationMs` INTEGER NULL COMMENT '执行耗时毫秒',
    `error` VARCHAR(191) NULL COMMENT '脱敏错误说明',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',

    INDEX `reqstack_ai_run_state_createdAt_idx`(`state`, `createdAt`),
    UNIQUE INDEX `reqstack_ai_run_taskId_scene_key`(`taskId`, `scene`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COMMENT='场景运行记录';


-- 工具调用轨迹
CREATE TABLE `reqstack_ai_tool_call` (
    `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '自增主键',
    `runId` BIGINT NOT NULL COMMENT '场景运行编号',
    `toolId` BIGINT NOT NULL COMMENT '工具编号',
    `callKey` VARCHAR(191) NOT NULL COMMENT '工具调用幂等标识',
    `name` VARCHAR(191) NOT NULL COMMENT '展示名或工具名',
    `effect` VARCHAR(191) NOT NULL COMMENT '读写性质',
    `state` VARCHAR(191) NOT NULL COMMENT '执行状态',
    `durationMs` INTEGER NULL COMMENT '执行耗时毫秒',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',

    UNIQUE INDEX `reqstack_ai_tool_call_callKey_key`(`callKey`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COMMENT='工具调用轨迹';


-- 人工确认提案
CREATE TABLE `reqstack_ai_action` (
    `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '自增主键',
    `callId` BIGINT NOT NULL COMMENT '工具调用编号',
    `reqId` BIGINT NOT NULL COMMENT '需求编号',
    `sourceVersion` INTEGER NOT NULL COMMENT '来源需求版本',
    `sourceDomain` BIGINT NULL COMMENT '来源板块编号',
    `payload` JSON NOT NULL COMMENT '等待确认的操作内容',
    `digest` VARCHAR(191) NOT NULL COMMENT '提案内容摘要',
    `state` VARCHAR(191) NOT NULL COMMENT '执行状态',
    `expiresAt` DATETIME(3) NOT NULL COMMENT '确认截止时间',
    `decidedBy` VARCHAR(191) NULL COMMENT '决策人',
    `decidedAt` DATETIME(3) NULL COMMENT '决策时间',
    `outcome` VARCHAR(191) NULL COMMENT '执行结果说明',

    UNIQUE INDEX `reqstack_ai_action_callId_key`(`callId`),
    INDEX `reqstack_ai_action_reqId_state_expiresAt_idx`(`reqId`, `state`, `expiresAt`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COMMENT='人工确认提案';


-- 智能体配置审计
CREATE TABLE `reqstack_ai_audit` (
    `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '自增主键',
    `actor` VARCHAR(191) NOT NULL COMMENT '操作人标识',
    `action` VARCHAR(191) NOT NULL COMMENT '操作名称',
    `target` VARCHAR(191) NOT NULL COMMENT '操作对象',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',

    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COMMENT='智能体配置审计';


-- 个人报告定时计划
CREATE TABLE `reqstack_report_schedule` (
    `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '记录主键',
    `userId` BIGINT NOT NULL COMMENT '所属用户编号',
    `period` VARCHAR(191) NOT NULL COMMENT '周期 week 或 month',
    `weekday` INTEGER NOT NULL COMMENT '周几或月内日，0 为月末',
    `clock` VARCHAR(191) NOT NULL COMMENT '上海时区时分',
    `filters` JSON NOT NULL COMMENT '人员、板块及周期条件',
    `enabled` BOOLEAN NOT NULL DEFAULT true COMMENT '是否启用',
    `nextAt` DATETIME(3) NOT NULL COMMENT '下次运行时间（UTC）',
    `version` INTEGER NOT NULL DEFAULT 1 COMMENT '版本号',

    INDEX `reqstack_report_schedule_enabled_nextAt_idx`(`enabled`, `nextAt`),
    INDEX `reqstack_report_schedule_userId_idx`(`userId`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COMMENT='个人报告定时计划';


-- 周期报告
CREATE TABLE `reqstack_work_report` (
    `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '记录主键',
    `userId` BIGINT NOT NULL COMMENT '所属用户编号',
    `title` VARCHAR(191) NOT NULL COMMENT '报告标题',
    `filters` JSON NOT NULL COMMENT '人员、板块及周期条件',
    `scopeKey` CHAR(64) NOT NULL COMMENT '当前用户的周期和筛选条件指纹',
    `slot` VARCHAR(191) NULL COMMENT '计划和原周期唯一标识，手动为空',
    `state` VARCHAR(191) NOT NULL COMMENT '任务执行状态',
    `error` VARCHAR(191) NULL COMMENT '失败说明',
    `sources` JSON NOT NULL COMMENT '引用来源与授权校验快照',
    `body` LONGTEXT NOT NULL COMMENT '报告正文',
    `version` INTEGER NOT NULL DEFAULT 1 COMMENT '版本号',
    `takenAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '资料截止时间',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    `updatedAt` DATETIME(3) NOT NULL COMMENT '修改时间',

    UNIQUE INDEX `reqstack_work_report_slot_key`(`slot`),
    INDEX `reqstack_work_report_userId_scopeKey_idx`(`userId`, `scopeKey`),
    INDEX `reqstack_work_report_state_createdAt_idx`(`state`, `createdAt`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COMMENT='周期报告';


-- 报告历史版本
CREATE TABLE `reqstack_report_revision` (
    `reportId` BIGINT NOT NULL COMMENT '所属报告',
    `version` INTEGER NOT NULL COMMENT '版本号',
    `body` LONGTEXT NOT NULL COMMENT '报告正文',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',

    PRIMARY KEY (`reportId`, `version`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COMMENT='报告历史版本';


ALTER TABLE `reqstack_role_user` ADD CONSTRAINT `reqstack_role_user_roleCode_fkey` FOREIGN KEY (`roleCode`) REFERENCES `reqstack_role`(`code`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `reqstack_role_user` ADD CONSTRAINT `reqstack_role_user_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `reqstack_user`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `reqstack_permission_role` ADD CONSTRAINT `reqstack_permission_role_permissionCode_fkey` FOREIGN KEY (`permissionCode`) REFERENCES `reqstack_permission`(`code`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `reqstack_permission_role` ADD CONSTRAINT `reqstack_permission_role_roleCode_fkey` FOREIGN KEY (`roleCode`) REFERENCES `reqstack_role`(`code`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `reqstack_domain_user` ADD CONSTRAINT `reqstack_domain_user_domainId_fkey` FOREIGN KEY (`domainId`) REFERENCES `reqstack_business_domain`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `reqstack_domain_user` ADD CONSTRAINT `reqstack_domain_user_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `reqstack_user`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `reqstack_requirement_tag` ADD CONSTRAINT `reqstack_requirement_tag_requirementId_fkey` FOREIGN KEY (`requirementId`) REFERENCES `reqstack_requirement`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `reqstack_requirement_tag` ADD CONSTRAINT `reqstack_requirement_tag_tagId_fkey` FOREIGN KEY (`tagId`) REFERENCES `reqstack_tag`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `reqstack_saved_filter` ADD CONSTRAINT `reqstack_saved_filter_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `reqstack_user`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `reqstack_requirement` ADD CONSTRAINT `reqstack_requirement_domainId_fkey` FOREIGN KEY (`domainId`) REFERENCES `reqstack_business_domain`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `reqstack_requirement_participant` ADD CONSTRAINT `reqstack_requirement_participant_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `reqstack_user`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `reqstack_requirement_participant` ADD CONSTRAINT `reqstack_requirement_participant_reqId_fkey` FOREIGN KEY (`reqId`) REFERENCES `reqstack_requirement`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `reqstack_requirement_history` ADD CONSTRAINT `reqstack_requirement_history_reqId_fkey` FOREIGN KEY (`reqId`) REFERENCES `reqstack_requirement`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `reqstack_requirement_follow_up` ADD CONSTRAINT `reqstack_requirement_follow_up_reqId_fkey` FOREIGN KEY (`reqId`) REFERENCES `reqstack_requirement`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `reqstack_notification` ADD CONSTRAINT `reqstack_notification_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `reqstack_user`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `reqstack_notification` ADD CONSTRAINT `reqstack_notification_reqId_fkey` FOREIGN KEY (`reqId`) REFERENCES `reqstack_requirement`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `reqstack_notification` ADD CONSTRAINT `reqstack_notification_followUpId_fkey` FOREIGN KEY (`followUpId`) REFERENCES `reqstack_requirement_follow_up`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `reqstack_requirement_agent_result` ADD CONSTRAINT `reqstack_requirement_agent_result_reqId_fkey` FOREIGN KEY (`reqId`) REFERENCES `reqstack_requirement`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `reqstack_requirement_external_link` ADD CONSTRAINT `reqstack_requirement_external_link_reqId_fkey` FOREIGN KEY (`reqId`) REFERENCES `reqstack_requirement`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `reqstack_requirement_attachment` ADD CONSTRAINT `reqstack_requirement_attachment_followUpId_fkey` FOREIGN KEY (`followUpId`) REFERENCES `reqstack_requirement_follow_up`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `reqstack_requirement_attachment` ADD CONSTRAINT `reqstack_requirement_attachment_reqId_fkey` FOREIGN KEY (`reqId`) REFERENCES `reqstack_requirement`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `reqstack_requirement_ai_task` ADD CONSTRAINT `reqstack_requirement_ai_task_reqId_fkey` FOREIGN KEY (`reqId`) REFERENCES `reqstack_requirement`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `reqstack_requirement_ai_task` ADD CONSTRAINT `reqstack_requirement_ai_task_providerId_fkey` FOREIGN KEY (`providerId`) REFERENCES `reqstack_ai_provider`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `reqstack_user_identity` ADD CONSTRAINT `reqstack_user_identity_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `reqstack_user`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `reqstack_user_identity` ADD CONSTRAINT `reqstack_user_identity_providerId_fkey` FOREIGN KEY (`providerId`) REFERENCES `reqstack_auth_provider`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `reqstack_login_ticket` ADD CONSTRAINT `reqstack_login_ticket_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `reqstack_user`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `reqstack_ai_model` ADD CONSTRAINT `reqstack_ai_model_providerId_fkey` FOREIGN KEY (`providerId`) REFERENCES `reqstack_ai_provider`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `reqstack_ai_agent` ADD CONSTRAINT `reqstack_ai_agent_modelId_fkey` FOREIGN KEY (`modelId`) REFERENCES `reqstack_ai_model`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `reqstack_ai_scene_binding` ADD CONSTRAINT `reqstack_ai_scene_binding_agentId_fkey` FOREIGN KEY (`agentId`) REFERENCES `reqstack_ai_agent`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `reqstack_ai_agent_tool` ADD CONSTRAINT `reqstack_ai_agent_tool_agentId_fkey` FOREIGN KEY (`agentId`) REFERENCES `reqstack_ai_agent`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `reqstack_ai_agent_tool` ADD CONSTRAINT `reqstack_ai_agent_tool_toolId_fkey` FOREIGN KEY (`toolId`) REFERENCES `reqstack_ai_tool`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `reqstack_ai_tool` ADD CONSTRAINT `reqstack_ai_tool_serverId_fkey` FOREIGN KEY (`serverId`) REFERENCES `reqstack_ai_mcp_server`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `reqstack_ai_run` ADD CONSTRAINT `reqstack_ai_run_taskId_fkey` FOREIGN KEY (`taskId`) REFERENCES `reqstack_requirement_ai_task`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `reqstack_ai_tool_call` ADD CONSTRAINT `reqstack_ai_tool_call_runId_fkey` FOREIGN KEY (`runId`) REFERENCES `reqstack_ai_run`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `reqstack_ai_action` ADD CONSTRAINT `reqstack_ai_action_callId_fkey` FOREIGN KEY (`callId`) REFERENCES `reqstack_ai_tool_call`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `reqstack_report_revision` ADD CONSTRAINT `reqstack_report_revision_reportId_fkey` FOREIGN KEY (`reportId`) REFERENCES `reqstack_work_report`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

START TRANSACTION;

-- 权限点
INSERT INTO `reqstack_permission` (`code`) VALUES
('admin'),
('manage'),
('submit'),
('view_all'),
('handle_own');

-- 系统内置角色
INSERT INTO `reqstack_role` (`code`, `name`, `color`, `sort`, `active`, `builtin`) VALUES
('ADMIN', '管理员', '#7952d4', 10, true, true),
('OWNER', '负责人', '#3366dd', 20, true, true),
('SUBMITTER', '提报人', '#506b97', 30, true, true),
('TEAM', '产研团队', '#07829a', 40, true, true);

-- 角色权限组合
INSERT INTO `reqstack_permission_role` (`permissionCode`, `roleCode`) VALUES
('admin', 'ADMIN'),
('manage', 'ADMIN'),
('submit', 'ADMIN'),
('manage', 'OWNER'),
('submit', 'OWNER'),
('submit', 'SUBMITTER'),
('submit', 'TEAM'),
('view_all', 'TEAM'),
('handle_own', 'TEAM');

-- 默认业务板块
INSERT INTO `reqstack_business_domain` (`name`) VALUES
('资财税采购'),
('数据中台'),
('财务数字化'),
('主数据'),
('BI 报表'),
('系统运维迭代'),
('商场经营罗盘');

-- 默认需求标签
INSERT INTO `reqstack_tag` (`name`) VALUES
('跨系统'),
('需协调'),
('重点项目');

-- 固定状态
INSERT INTO `reqstack_dictionary_item` (`kind`, `code`, `name`, `sort`, `active`) VALUES
('status', 'PENDING', '待跟进', 0, true),
('status', 'IN_PROGRESS', '跟进中', 1, true),
('status', 'DONE', '已完成', 2, true);

-- 完成类型，仅正常完成计入实际交付
INSERT INTO `reqstack_dictionary_item` (`kind`, `code`, `name`, `sort`, `active`, `delivery`) VALUES
('completion', 'NORMAL', '正常完成', 0, true, true),
('completion', 'CANCELLED', '需求取消', 1, true, false),
('completion', 'DECLINED', '需求驳回', 2, true, false),
('completion', 'DUPLICATE', '重复需求', 3, true, false),
('completion', 'UNNECESSARY', '无需处理', 4, true, false);

-- 固定优先级
INSERT INTO `reqstack_dictionary_item` (`kind`, `code`, `name`, `sort`, `active`) VALUES
('priority', 'P0', '紧急', 0, true),
('priority', 'P1', '高', 1, true),
('priority', 'P2', '中', 2, true),
('priority', 'P3', '低', 3, true);

-- 默认需求类型
INSERT INTO `reqstack_dictionary_item` (`kind`, `code`, `name`, `sort`, `active`) VALUES
('type', 'T0', '新功能', 0, true),
('type', 'T1', '优化', 1, true),
('type', 'T2', '数据报表', 2, true),
('type', 'T3', '故障修复', 3, true),
('type', 'T4', '咨询', 4, true),
('type', 'T5', '立项支持', 5, true);

-- 工作台提醒阈值
INSERT INTO `reqstack_system_config` (`key`, `value`) VALUES
('soon', 3),
('stale', 7);

-- 默认允许本地账号密码登录
INSERT INTO `reqstack_auth_settings` (`id`, `localEnabled`, `updatedAt`) VALUES
(1, true, CURRENT_TIMESTAMP(3));

-- 仅新库有此标记，创建管理员和移除标记在服务的同一事务中完成。
INSERT INTO `reqstack_system_config` (`key`, `value`) VALUES ('bootstrapAdmin', 1);

COMMIT;
