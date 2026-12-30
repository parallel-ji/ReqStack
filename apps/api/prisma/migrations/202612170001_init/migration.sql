-- CreateTable
CREATE TABLE `reqstack_user` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `username` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `email` VARCHAR(191) NULL,
    `password` VARCHAR(191) NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `global` BOOLEAN NOT NULL DEFAULT false,
    `session` INTEGER NOT NULL DEFAULT 1,

    UNIQUE INDEX `reqstack_user_username_key`(`username`),
    UNIQUE INDEX `reqstack_user_email_key`(`email`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

-- CreateTable
CREATE TABLE `reqstack_role` (
    `code` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `color` VARCHAR(191) NULL,
    `sort` INTEGER NOT NULL DEFAULT 0,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `builtin` BOOLEAN NOT NULL DEFAULT false,

    UNIQUE INDEX `reqstack_role_name_key`(`name`),
    PRIMARY KEY (`code`)
) DEFAULT CHARACTER SET utf8mb4;

-- CreateTable
CREATE TABLE `reqstack_permission` (
    `code` VARCHAR(191) NOT NULL,

    PRIMARY KEY (`code`)
) DEFAULT CHARACTER SET utf8mb4;

-- CreateTable
CREATE TABLE `reqstack_business_domain` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(191) NOT NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,

    UNIQUE INDEX `reqstack_business_domain_name_key`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

-- CreateTable
CREATE TABLE `reqstack_tag` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(191) NOT NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,

    UNIQUE INDEX `reqstack_tag_name_key`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

-- CreateTable
CREATE TABLE `reqstack_role_user` (
    `roleCode` VARCHAR(191) NOT NULL,
    `userId` BIGINT NOT NULL,

    INDEX `reqstack_role_user_userId_idx`(`userId`),
    PRIMARY KEY (`roleCode`, `userId`)
) DEFAULT CHARACTER SET utf8mb4;

-- CreateTable
CREATE TABLE `reqstack_permission_role` (
    `permissionCode` VARCHAR(191) NOT NULL,
    `roleCode` VARCHAR(191) NOT NULL,

    INDEX `reqstack_permission_role_roleCode_idx`(`roleCode`),
    PRIMARY KEY (`permissionCode`, `roleCode`)
) DEFAULT CHARACTER SET utf8mb4;

-- CreateTable
CREATE TABLE `reqstack_domain_user` (
    `domainId` BIGINT NOT NULL,
    `userId` BIGINT NOT NULL,

    INDEX `reqstack_domain_user_userId_idx`(`userId`),
    PRIMARY KEY (`domainId`, `userId`)
) DEFAULT CHARACTER SET utf8mb4;

-- CreateTable
CREATE TABLE `reqstack_requirement_tag` (
    `requirementId` BIGINT NOT NULL,
    `tagId` BIGINT NOT NULL,

    INDEX `reqstack_requirement_tag_tagId_idx`(`tagId`),
    PRIMARY KEY (`requirementId`, `tagId`)
) DEFAULT CHARACTER SET utf8mb4;

-- CreateTable
CREATE TABLE `reqstack_dictionary_item` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `delivery` BOOLEAN NOT NULL DEFAULT false,
    `used` BOOLEAN NOT NULL DEFAULT false,
    `kind` VARCHAR(191) NOT NULL,
    `code` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `color` VARCHAR(191) NULL,
    `sort` INTEGER NOT NULL DEFAULT 0,
    `active` BOOLEAN NOT NULL DEFAULT true,

    UNIQUE INDEX `reqstack_dictionary_item_kind_code_key`(`kind`, `code`),
    UNIQUE INDEX `reqstack_dictionary_item_kind_name_key`(`kind`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

-- CreateTable
CREATE TABLE `reqstack_system_config` (
    `key` VARCHAR(191) NOT NULL,
    `value` INTEGER NOT NULL,

    PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4;

-- CreateTable
CREATE TABLE `reqstack_saved_filter` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `userId` BIGINT NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `criteria` JSON NOT NULL,

    UNIQUE INDEX `reqstack_saved_filter_userId_name_key`(`userId`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

-- CreateTable
CREATE TABLE `reqstack_requirement_sequence` (
    `day` VARCHAR(191) NOT NULL,
    `count` INTEGER NOT NULL,

    PRIMARY KEY (`day`)
) DEFAULT CHARACTER SET utf8mb4;

-- CreateTable
CREATE TABLE `reqstack_requirement` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `reqNo` VARCHAR(191) NOT NULL,
    `title` VARCHAR(300) NOT NULL,
    `originalContent` LONGTEXT NOT NULL,
    `description` TEXT NULL,
    `goal` TEXT NULL,
    `remark` TEXT NULL,
    `domainId` BIGINT NULL,
    `type` VARCHAR(191) NULL,
    `priority` VARCHAR(191) NOT NULL DEFAULT 'P2',
    `status` VARCHAR(191) NOT NULL DEFAULT 'PENDING',
    `isHeld` BOOLEAN NOT NULL DEFAULT false,
    `holdReason` TEXT NULL,
    `completionType` VARCHAR(191) NULL,
    `completionName` VARCHAR(191) NULL,
    `countsAsDelivery` BOOLEAN NOT NULL DEFAULT false,
    `source` VARCHAR(191) NOT NULL,
    `externalId` VARCHAR(191) NULL,
    `creator` VARCHAR(191) NOT NULL,
    `creatorName` VARCHAR(191) NOT NULL,
    `submitterId` BIGINT NULL,
    `submitterName` VARCHAR(191) NULL,
    `ownerId` BIGINT NULL,
    `expectedOnlineDate` VARCHAR(191) NULL,
    `plannedOnlineDate` VARCHAR(191) NULL,
    `deliveredAt` DATETIME(3) NULL,
    `closedAt` DATETIME(3) NULL,
    `nextFollowUpAt` VARCHAR(191) NULL,
    `lastFollowUpAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `businessFeedback` TEXT NULL,
    `feedbackAt` DATETIME(3) NULL,
    `evaluationSummary` TEXT NULL,
    `workload` DOUBLE NULL,
    `risk` VARCHAR(191) NULL,
    `riskDesc` TEXT NULL,
    `reason` TEXT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `deletedAt` DATETIME(3) NULL,
    `deletedBy` VARCHAR(191) NULL,
    `nextStep` TEXT NULL,

    UNIQUE INDEX `reqstack_requirement_reqNo_key`(`reqNo`),
    INDEX `reqstack_requirement_domainId_status_idx`(`domainId`, `status`),
    INDEX `reqstack_requirement_ownerId_status_idx`(`ownerId`, `status`),
    INDEX `reqstack_requirement_submitterId_idx`(`submitterId`),
    INDEX `reqstack_requirement_updatedAt_id_idx`(`updatedAt`, `id`),
    INDEX `reqstack_requirement_createdAt_idx`(`createdAt`),
    INDEX `reqstack_requirement_deletedAt_status_idx`(`deletedAt`, `status`),
    UNIQUE INDEX `reqstack_requirement_creator_externalId_key`(`creator`, `externalId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

-- CreateTable
CREATE TABLE `reqstack_requirement_participant` (
    `reqId` BIGINT NOT NULL,
    `userId` BIGINT NOT NULL,
    `kind` VARCHAR(191) NOT NULL,

    PRIMARY KEY (`reqId`, `userId`, `kind`)
) DEFAULT CHARACTER SET utf8mb4;

-- CreateTable
CREATE TABLE `reqstack_requirement_history` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `reqId` BIGINT NOT NULL,
    `actor` VARCHAR(191) NOT NULL,
    `actorName` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `action` VARCHAR(191) NOT NULL,
    `changes` JSON NOT NULL,

    INDEX `reqstack_requirement_history_reqId_createdAt_idx`(`reqId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

-- CreateTable
CREATE TABLE `reqstack_requirement_follow_up` (
    `occurredOn` VARCHAR(10) NOT NULL,
    `ownerAt` BIGINT NULL,
    `domainAt` BIGINT NULL,
    `sharedAt` DATETIME(3) NULL,
    `sharedBy` VARCHAR(191) NULL,
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `reqId` BIGINT NOT NULL,
    `actor` VARCHAR(191) NOT NULL,
    `actorName` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `content` TEXT NOT NULL,
    `conclusion` TEXT NULL,
    `nextStep` TEXT NULL,
    `nextFollowUpAt` VARCHAR(191) NULL,

    INDEX `reqstack_requirement_follow_up_occurredOn_reqId_idx`(`occurredOn`, `reqId`),
    INDEX `reqstack_requirement_follow_up_reqId_createdAt_idx`(`reqId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

-- CreateTable
CREATE TABLE `reqstack_notification` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `userId` BIGINT NOT NULL,
    `reqId` BIGINT NOT NULL,
    `followUpId` BIGINT NOT NULL,
    `actor` VARCHAR(191) NOT NULL,
    `actorName` VARCHAR(191) NOT NULL,
    `readAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `reqstack_notification_userId_readAt_createdAt_idx`(`userId`, `readAt`, `createdAt`),
    INDEX `reqstack_notification_reqId_idx`(`reqId`),
    INDEX `reqstack_notification_followUpId_idx`(`followUpId`),
    UNIQUE INDEX `reqstack_notification_userId_followUpId_key`(`userId`, `followUpId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

-- CreateTable
CREATE TABLE `reqstack_requirement_agent_result` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `reqId` BIGINT NOT NULL,
    `actor` VARCHAR(191) NOT NULL,
    `actorName` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `analysisId` VARCHAR(191) NOT NULL,
    `sourceVersion` INTEGER NOT NULL,
    `sourceDomain` BIGINT NULL,
    `business` JSON NULL,
    `payload` JSON NOT NULL,
    `adopted` JSON NULL,

    INDEX `reqstack_requirement_agent_result_reqId_createdAt_idx`(`reqId`, `createdAt`),
    UNIQUE INDEX `reqstack_requirement_agent_result_reqId_actor_analysisId_key`(`reqId`, `actor`, `analysisId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

-- CreateTable
CREATE TABLE `reqstack_requirement_external_link` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `reqId` BIGINT NOT NULL,
    `actor` VARCHAR(191) NOT NULL,
    `actorName` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `ticket` VARCHAR(191) NOT NULL,
    `url` TEXT NOT NULL,

    INDEX `reqstack_requirement_external_link_reqId_createdAt_idx`(`reqId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

-- CreateTable
CREATE TABLE `reqstack_requirement_attachment` (
    `followUpId` BIGINT NULL,
    `audience` VARCHAR(191) NOT NULL DEFAULT 'INTERNAL',
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `reqId` BIGINT NOT NULL,
    `actor` VARCHAR(191) NOT NULL,
    `actorName` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `filename` VARCHAR(191) NOT NULL,
    `storageKey` VARCHAR(191) NOT NULL,
    `size` INTEGER NOT NULL,
    `deletedAt` DATETIME(3) NULL,

    UNIQUE INDEX `reqstack_requirement_attachment_storageKey_key`(`storageKey`),
    INDEX `reqstack_requirement_attachment_followUpId_idx`(`followUpId`),
    INDEX `reqstack_requirement_attachment_reqId_createdAt_idx`(`reqId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

-- CreateTable
CREATE TABLE `reqstack_api_token` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(191) NOT NULL,
    `digest` VARCHAR(191) NOT NULL,
    `scopes` JSON NOT NULL,
    `domains` JSON NOT NULL,
    `global` BOOLEAN NOT NULL,
    `expiresAt` DATETIME(3) NOT NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `reqstack_api_token_digest_key`(`digest`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

-- CreateTable
CREATE TABLE `reqstack_api_request_log` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `requestId` VARCHAR(191) NOT NULL,
    `actor` VARCHAR(191) NULL,
    `method` VARCHAR(191) NOT NULL,
    `path` TEXT NOT NULL,
    `status` INTEGER NOT NULL,
    `duration` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `reqstack_api_request_log_requestId_key`(`requestId`),
    INDEX `reqstack_api_request_log_createdAt_idx`(`createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

-- CreateTable
CREATE TABLE `reqstack_idempotency` (
    `key` VARCHAR(191) NOT NULL,
    `digest` VARCHAR(191) NOT NULL,
    `result` JSON NOT NULL,

    PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4;

-- CreateTable
CREATE TABLE `reqstack_ai_settings` (
    `id` INTEGER NOT NULL,
    `enabled` BOOLEAN NOT NULL,
    `autoAnalyze` BOOLEAN NOT NULL,
    `timeoutSeconds` INTEGER NOT NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

-- CreateTable
CREATE TABLE `reqstack_ai_provider` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `type` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `enabled` BOOLEAN NOT NULL DEFAULT false,
    `config` JSON NOT NULL,
    `secret` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `reqstack_ai_provider_name_key`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

-- CreateTable
CREATE TABLE `reqstack_requirement_ai_task` (
    `plan` JSON NULL,
    `id` VARCHAR(36) NOT NULL,
    `reqId` BIGINT NOT NULL,
    `activeReqId` BIGINT NULL,
    `providerId` BIGINT NULL,
    `actor` VARCHAR(191) NOT NULL,
    `sourceVersion` INTEGER NOT NULL,
    `state` VARCHAR(191) NOT NULL,
    `error` VARCHAR(191) NULL,
    `runs` JSON NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `reqstack_requirement_ai_task_activeReqId_key`(`activeReqId`),
    INDEX `reqstack_requirement_ai_task_reqId_createdAt_idx`(`reqId`, `createdAt`),
    INDEX `reqstack_requirement_ai_task_state_updatedAt_idx`(`state`, `updatedAt`),
    INDEX `reqstack_requirement_ai_task_providerId_idx`(`providerId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

-- CreateTable
CREATE TABLE `reqstack_auth_settings` (
    `id` INTEGER NOT NULL,
    `localEnabled` BOOLEAN NOT NULL DEFAULT true,
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

-- CreateTable
CREATE TABLE `reqstack_auth_provider` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `type` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `enabled` BOOLEAN NOT NULL DEFAULT false,
    `sort` INTEGER NOT NULL DEFAULT 0,
    `config` JSON NOT NULL,
    `secret` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `reqstack_auth_provider_name_key`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

-- CreateTable
CREATE TABLE `reqstack_user_identity` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `userId` BIGINT NOT NULL,
    `providerId` BIGINT NOT NULL,
    `subject` VARCHAR(191) NOT NULL,
    `email` VARCHAR(191) NULL,
    `lastLoginAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `reqstack_user_identity_providerId_subject_key`(`providerId`, `subject`),
    UNIQUE INDEX `reqstack_user_identity_userId_providerId_key`(`userId`, `providerId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

-- CreateTable
CREATE TABLE `reqstack_auth_request` (
    `stateDigest` VARCHAR(191) NOT NULL,
    `providerId` BIGINT NOT NULL,
    `nonce` VARCHAR(191) NULL,
    `verifier` VARCHAR(191) NOT NULL,
    `returnTo` VARCHAR(500) NULL,
    `expiresAt` DATETIME(3) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `reqstack_auth_request_expiresAt_idx`(`expiresAt`),
    PRIMARY KEY (`stateDigest`)
) DEFAULT CHARACTER SET utf8mb4;

-- CreateTable
CREATE TABLE `reqstack_login_ticket` (
    `digest` VARCHAR(191) NOT NULL,
    `userId` BIGINT NOT NULL,
    `providerId` BIGINT NULL,
    `expiresAt` DATETIME(3) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `reqstack_login_ticket_expiresAt_idx`(`expiresAt`),
    INDEX `reqstack_login_ticket_userId_idx`(`userId`),
    PRIMARY KEY (`digest`)
) DEFAULT CHARACTER SET utf8mb4;

-- CreateTable
CREATE TABLE `reqstack_ai_model` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `providerId` BIGINT NOT NULL,
    `modelKey` VARCHAR(100) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `supportsTools` BOOLEAN NOT NULL DEFAULT false,
    `enabled` BOOLEAN NOT NULL DEFAULT true,
    `revision` INTEGER NOT NULL DEFAULT 1,

    UNIQUE INDEX `reqstack_ai_model_providerId_modelKey_key`(`providerId`, `modelKey`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

-- CreateTable
CREATE TABLE `reqstack_ai_agent` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(191) NOT NULL,
    `modelId` BIGINT NOT NULL,
    `instruction` TEXT NOT NULL,
    `maxTurns` INTEGER NOT NULL DEFAULT 6,
    `maxCalls` INTEGER NOT NULL DEFAULT 8,
    `enabled` BOOLEAN NOT NULL DEFAULT true,
    `revision` INTEGER NOT NULL DEFAULT 1,

    UNIQUE INDEX `reqstack_ai_agent_name_key`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

-- CreateTable
CREATE TABLE `reqstack_ai_scene_binding` (
    `scene` VARCHAR(191) NOT NULL,
    `agentId` BIGINT NOT NULL,
    `enabled` BOOLEAN NOT NULL DEFAULT true,
    `revision` INTEGER NOT NULL DEFAULT 1,

    PRIMARY KEY (`scene`)
) DEFAULT CHARACTER SET utf8mb4;

-- CreateTable
CREATE TABLE `reqstack_ai_agent_tool` (
    `agentId` BIGINT NOT NULL,
    `toolId` BIGINT NOT NULL,

    PRIMARY KEY (`agentId`, `toolId`)
) DEFAULT CHARACTER SET utf8mb4;

-- CreateTable
CREATE TABLE `reqstack_ai_mcp_server` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(191) NOT NULL,
    `endpoint` VARCHAR(512) NOT NULL,
    `authType` VARCHAR(191) NOT NULL,
    `authHeader` VARCHAR(191) NULL,
    `secret` TEXT NULL,
    `enabled` BOOLEAN NOT NULL DEFAULT true,
    `revision` INTEGER NOT NULL DEFAULT 1,
    `lastCheckAt` DATETIME(3) NULL,

    UNIQUE INDEX `reqstack_ai_mcp_server_name_key`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

-- CreateTable
CREATE TABLE `reqstack_ai_tool` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `toolKey` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `description` TEXT NOT NULL,
    `serverId` BIGINT NULL,
    `inputSchema` JSON NOT NULL,
    `schemaHash` VARCHAR(191) NOT NULL,
    `effect` VARCHAR(191) NOT NULL,
    `permission` VARCHAR(191) NOT NULL,
    `scenes` JSON NOT NULL,
    `domains` JSON NOT NULL,
    `enabled` BOOLEAN NOT NULL DEFAULT false,
    `available` BOOLEAN NOT NULL DEFAULT true,
    `revision` INTEGER NOT NULL DEFAULT 1,

    UNIQUE INDEX `reqstack_ai_tool_toolKey_key`(`toolKey`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

-- CreateTable
CREATE TABLE `reqstack_ai_run` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `taskId` VARCHAR(36) NULL,
    `scene` VARCHAR(191) NOT NULL,
    `actor` VARCHAR(191) NOT NULL,
    `agentId` BIGINT NOT NULL,
    `modelId` BIGINT NOT NULL,
    `snapshot` JSON NOT NULL,
    `state` VARCHAR(191) NOT NULL,
    `durationMs` INTEGER NULL,
    `error` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `reqstack_ai_run_state_createdAt_idx`(`state`, `createdAt`),
    UNIQUE INDEX `reqstack_ai_run_taskId_scene_key`(`taskId`, `scene`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

-- CreateTable
CREATE TABLE `reqstack_ai_tool_call` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `runId` BIGINT NOT NULL,
    `toolId` BIGINT NOT NULL,
    `callKey` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `effect` VARCHAR(191) NOT NULL,
    `state` VARCHAR(191) NOT NULL,
    `durationMs` INTEGER NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `reqstack_ai_tool_call_callKey_key`(`callKey`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

-- CreateTable
CREATE TABLE `reqstack_ai_action` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `callId` BIGINT NOT NULL,
    `reqId` BIGINT NOT NULL,
    `sourceVersion` INTEGER NOT NULL,
    `sourceDomain` BIGINT NULL,
    `payload` JSON NOT NULL,
    `digest` VARCHAR(191) NOT NULL,
    `state` VARCHAR(191) NOT NULL,
    `expiresAt` DATETIME(3) NOT NULL,
    `decidedBy` VARCHAR(191) NULL,
    `decidedAt` DATETIME(3) NULL,
    `outcome` VARCHAR(191) NULL,

    UNIQUE INDEX `reqstack_ai_action_callId_key`(`callId`),
    INDEX `reqstack_ai_action_reqId_state_expiresAt_idx`(`reqId`, `state`, `expiresAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

-- CreateTable
CREATE TABLE `reqstack_ai_audit` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `actor` VARCHAR(191) NOT NULL,
    `action` VARCHAR(191) NOT NULL,
    `target` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

-- CreateTable
CREATE TABLE `reqstack_report_schedule` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `userId` BIGINT NOT NULL,
    `period` VARCHAR(191) NOT NULL,
    `weekday` INTEGER NOT NULL,
    `clock` VARCHAR(191) NOT NULL,
    `filters` JSON NOT NULL,
    `enabled` BOOLEAN NOT NULL DEFAULT true,
    `nextAt` DATETIME(3) NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,

    INDEX `reqstack_report_schedule_enabled_nextAt_idx`(`enabled`, `nextAt`),
    INDEX `reqstack_report_schedule_userId_idx`(`userId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

-- CreateTable
CREATE TABLE `reqstack_work_report` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `userId` BIGINT NOT NULL,
    `title` VARCHAR(191) NOT NULL,
    `filters` JSON NOT NULL,
    `scopeKey` CHAR(64) NOT NULL,
    `slot` VARCHAR(191) NULL,
    `state` VARCHAR(191) NOT NULL,
    `error` VARCHAR(191) NULL,
    `sources` JSON NOT NULL,
    `body` LONGTEXT NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `takenAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `reqstack_work_report_slot_key`(`slot`),
    INDEX `reqstack_work_report_userId_scopeKey_idx`(`userId`, `scopeKey`),
    INDEX `reqstack_work_report_state_createdAt_idx`(`state`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

-- CreateTable
CREATE TABLE `reqstack_report_revision` (
    `reportId` BIGINT NOT NULL,
    `version` INTEGER NOT NULL,
    `body` LONGTEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`reportId`, `version`)
) DEFAULT CHARACTER SET utf8mb4;

-- AddForeignKey
ALTER TABLE `reqstack_role_user` ADD CONSTRAINT `reqstack_role_user_roleCode_fkey` FOREIGN KEY (`roleCode`) REFERENCES `reqstack_role`(`code`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reqstack_role_user` ADD CONSTRAINT `reqstack_role_user_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `reqstack_user`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reqstack_permission_role` ADD CONSTRAINT `reqstack_permission_role_permissionCode_fkey` FOREIGN KEY (`permissionCode`) REFERENCES `reqstack_permission`(`code`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reqstack_permission_role` ADD CONSTRAINT `reqstack_permission_role_roleCode_fkey` FOREIGN KEY (`roleCode`) REFERENCES `reqstack_role`(`code`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reqstack_domain_user` ADD CONSTRAINT `reqstack_domain_user_domainId_fkey` FOREIGN KEY (`domainId`) REFERENCES `reqstack_business_domain`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reqstack_domain_user` ADD CONSTRAINT `reqstack_domain_user_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `reqstack_user`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reqstack_requirement_tag` ADD CONSTRAINT `reqstack_requirement_tag_requirementId_fkey` FOREIGN KEY (`requirementId`) REFERENCES `reqstack_requirement`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reqstack_requirement_tag` ADD CONSTRAINT `reqstack_requirement_tag_tagId_fkey` FOREIGN KEY (`tagId`) REFERENCES `reqstack_tag`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reqstack_saved_filter` ADD CONSTRAINT `reqstack_saved_filter_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `reqstack_user`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reqstack_requirement` ADD CONSTRAINT `reqstack_requirement_domainId_fkey` FOREIGN KEY (`domainId`) REFERENCES `reqstack_business_domain`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reqstack_requirement_participant` ADD CONSTRAINT `reqstack_requirement_participant_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `reqstack_user`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reqstack_requirement_participant` ADD CONSTRAINT `reqstack_requirement_participant_reqId_fkey` FOREIGN KEY (`reqId`) REFERENCES `reqstack_requirement`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reqstack_requirement_history` ADD CONSTRAINT `reqstack_requirement_history_reqId_fkey` FOREIGN KEY (`reqId`) REFERENCES `reqstack_requirement`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reqstack_requirement_follow_up` ADD CONSTRAINT `reqstack_requirement_follow_up_reqId_fkey` FOREIGN KEY (`reqId`) REFERENCES `reqstack_requirement`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reqstack_notification` ADD CONSTRAINT `reqstack_notification_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `reqstack_user`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reqstack_notification` ADD CONSTRAINT `reqstack_notification_reqId_fkey` FOREIGN KEY (`reqId`) REFERENCES `reqstack_requirement`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reqstack_notification` ADD CONSTRAINT `reqstack_notification_followUpId_fkey` FOREIGN KEY (`followUpId`) REFERENCES `reqstack_requirement_follow_up`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reqstack_requirement_agent_result` ADD CONSTRAINT `reqstack_requirement_agent_result_reqId_fkey` FOREIGN KEY (`reqId`) REFERENCES `reqstack_requirement`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reqstack_requirement_external_link` ADD CONSTRAINT `reqstack_requirement_external_link_reqId_fkey` FOREIGN KEY (`reqId`) REFERENCES `reqstack_requirement`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reqstack_requirement_attachment` ADD CONSTRAINT `reqstack_requirement_attachment_followUpId_fkey` FOREIGN KEY (`followUpId`) REFERENCES `reqstack_requirement_follow_up`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reqstack_requirement_attachment` ADD CONSTRAINT `reqstack_requirement_attachment_reqId_fkey` FOREIGN KEY (`reqId`) REFERENCES `reqstack_requirement`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reqstack_requirement_ai_task` ADD CONSTRAINT `reqstack_requirement_ai_task_reqId_fkey` FOREIGN KEY (`reqId`) REFERENCES `reqstack_requirement`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reqstack_requirement_ai_task` ADD CONSTRAINT `reqstack_requirement_ai_task_providerId_fkey` FOREIGN KEY (`providerId`) REFERENCES `reqstack_ai_provider`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reqstack_user_identity` ADD CONSTRAINT `reqstack_user_identity_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `reqstack_user`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reqstack_user_identity` ADD CONSTRAINT `reqstack_user_identity_providerId_fkey` FOREIGN KEY (`providerId`) REFERENCES `reqstack_auth_provider`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reqstack_login_ticket` ADD CONSTRAINT `reqstack_login_ticket_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `reqstack_user`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reqstack_ai_model` ADD CONSTRAINT `reqstack_ai_model_providerId_fkey` FOREIGN KEY (`providerId`) REFERENCES `reqstack_ai_provider`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reqstack_ai_agent` ADD CONSTRAINT `reqstack_ai_agent_modelId_fkey` FOREIGN KEY (`modelId`) REFERENCES `reqstack_ai_model`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reqstack_ai_scene_binding` ADD CONSTRAINT `reqstack_ai_scene_binding_agentId_fkey` FOREIGN KEY (`agentId`) REFERENCES `reqstack_ai_agent`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reqstack_ai_agent_tool` ADD CONSTRAINT `reqstack_ai_agent_tool_agentId_fkey` FOREIGN KEY (`agentId`) REFERENCES `reqstack_ai_agent`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reqstack_ai_agent_tool` ADD CONSTRAINT `reqstack_ai_agent_tool_toolId_fkey` FOREIGN KEY (`toolId`) REFERENCES `reqstack_ai_tool`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reqstack_ai_tool` ADD CONSTRAINT `reqstack_ai_tool_serverId_fkey` FOREIGN KEY (`serverId`) REFERENCES `reqstack_ai_mcp_server`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reqstack_ai_run` ADD CONSTRAINT `reqstack_ai_run_taskId_fkey` FOREIGN KEY (`taskId`) REFERENCES `reqstack_requirement_ai_task`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reqstack_ai_tool_call` ADD CONSTRAINT `reqstack_ai_tool_call_runId_fkey` FOREIGN KEY (`runId`) REFERENCES `reqstack_ai_run`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reqstack_ai_action` ADD CONSTRAINT `reqstack_ai_action_callId_fkey` FOREIGN KEY (`callId`) REFERENCES `reqstack_ai_tool_call`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reqstack_report_revision` ADD CONSTRAINT `reqstack_report_revision_reportId_fkey` FOREIGN KEY (`reportId`) REFERENCES `reqstack_work_report`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- Initialize local login settings
INSERT INTO `reqstack_auth_settings` (`id`, `localEnabled`, `updatedAt`) VALUES (1, true, CURRENT_TIMESTAMP(3));
