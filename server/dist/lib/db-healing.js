"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.ensureGeneratedCvTemplateAssignedAtColumn = ensureGeneratedCvTemplateAssignedAtColumn;
exports.ensureDatabaseSchema = ensureDatabaseSchema;
const db_1 = require("../db");
const drizzle_orm_1 = require("drizzle-orm");
let templateAssignedAtReadyPromise = null;
/**
 * Lazily ensures GeneratedCV.templateAssignedAt exists and backfills legacy rows
 * from their createdAt timestamp so existing CVs preserve their day count.
 */
function ensureGeneratedCvTemplateAssignedAtColumn() {
    if (!templateAssignedAtReadyPromise) {
        templateAssignedAtReadyPromise = (async () => {
            try {
                await db_1.pool.query('ALTER TABLE `GeneratedCV` ADD COLUMN `templateAssignedAt` DATETIME(3) NULL');
                console.log(`✅ Successfully added column 'templateAssignedAt' to GeneratedCV table.`);
            }
            catch (e) {
                const msg = String(e?.message || e);
                if (!msg.includes('Duplicate column') && !msg.includes('already exists')) {
                    throw e;
                }
            }
            await db_1.pool
                .query('UPDATE `GeneratedCV` SET `templateAssignedAt` = COALESCE(`createdAt`, NOW(3)) WHERE `templateAssignedAt` IS NULL')
                .catch(() => { });
            await db_1.pool
                .query('ALTER TABLE `GeneratedCV` MODIFY COLUMN `templateAssignedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)')
                .catch(() => { });
        })().catch((err) => {
            templateAssignedAtReadyPromise = null;
            throw err;
        });
    }
    return templateAssignedAtReadyPromise;
}
async function ensureDatabaseSchema() {
    console.log('🔧 Starting database self-healing schema checks...');
    const executeRaw = async (query, params = []) => {
        return await db_1.pool.query(query, params);
    };
    const queryRaw = async (query, params = []) => {
        const [rows] = await db_1.pool.query(query, params);
        return rows;
    };
    // 1. Create Core Better Auth Tables
    try {
        await executeRaw(`
      CREATE TABLE IF NOT EXISTS \`User\` (
        \`id\` VARCHAR(191) NOT NULL,
        \`name\` VARCHAR(191) NOT NULL,
        \`email\` VARCHAR(191) NOT NULL,
        \`emailVerified\` TINYINT(1) NOT NULL DEFAULT 0,
        \`image\` VARCHAR(191) NULL,
        \`role\` VARCHAR(191) NOT NULL DEFAULT 'user',
        \`agency\` VARCHAR(191) NULL,
        \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updatedAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`User_email_key\` (\`email\`),
        INDEX \`User_email_idx\` (\`email\`),
        INDEX \`User_role_idx\` (\`role\`)
      ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
    `);
        console.log(`✅ Verified/Created 'User' table.`);
    }
    catch (e) {
        console.warn('⚠️ User table check warning:', e.message || e);
    }
    try {
        await executeRaw(`ALTER TABLE \`User\` ADD COLUMN \`agency\` VARCHAR(191) NULL`);
        console.log(`✅ Successfully added column 'agency' to User table.`);
    }
    catch (e) {
        const msg = e.message || String(e);
        if (!msg.includes('Duplicate column') && !msg.includes('already exists')) {
            console.warn(`⚠️ User column fallback update warning for 'agency':`, msg);
        }
    }
    try {
        await executeRaw(`ALTER TABLE \`User\` ADD COLUMN \`majorAgency\` VARCHAR(191) NULL`);
        console.log(`✅ Successfully added column 'majorAgency' to User table.`);
    }
    catch (e) {
        const msg = e.message || String(e);
        if (!msg.includes('Duplicate column') && !msg.includes('already exists')) {
            console.warn(`⚠️ User column fallback update warning for 'majorAgency':`, msg);
        }
    }
    try {
        await executeRaw(`
      CREATE TABLE IF NOT EXISTS \`Session\` (
        \`id\` VARCHAR(191) NOT NULL,
        \`expiresAt\` DATETIME(3) NOT NULL,
        \`token\` VARCHAR(191) NOT NULL,
        \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updatedAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        \`ipAddress\` VARCHAR(191) NULL,
        \`userAgent\` TEXT NULL,
        \`userId\` VARCHAR(191) NOT NULL,
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`Session_token_key\` (\`token\`),
        INDEX \`Session_token_idx\` (\`token\`),
        INDEX \`Session_userId_idx\` (\`userId\`),
        FOREIGN KEY (\`userId\`) REFERENCES \`User\`(\`id\`) ON DELETE CASCADE ON UPDATE CASCADE
      ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
    `);
        console.log(`✅ Verified/Created 'Session' table.`);
    }
    catch (e) {
        console.warn('⚠️ Session table check warning:', e.message || e);
    }
    try {
        await executeRaw(`
      CREATE TABLE IF NOT EXISTS \`Account\` (
        \`id\` VARCHAR(191) NOT NULL,
        \`accountId\` VARCHAR(191) NOT NULL,
        \`providerId\` VARCHAR(191) NOT NULL,
        \`issuer\` VARCHAR(191) NULL,
        \`accessToken\` TEXT NULL,
        \`refreshToken\` TEXT NULL,
        \`idToken\` TEXT NULL,
        \`accessTokenExpiresAt\` DATETIME(3) NULL,
        \`refreshTokenExpiresAt\` DATETIME(3) NULL,
        \`scope\` VARCHAR(191) NULL,
        \`password\` TEXT NULL,
        \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updatedAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        \`userId\` VARCHAR(191) NOT NULL,
        PRIMARY KEY (\`id\`),
        INDEX \`Account_userId_idx\` (\`userId\`),
        INDEX \`Account_providerId_accountId_idx\` (\`providerId\`, \`accountId\`),
        FOREIGN KEY (\`userId\`) REFERENCES \`User\`(\`id\`) ON DELETE CASCADE ON UPDATE CASCADE
      ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
    `);
        console.log(`✅ Verified/Created 'Account' table.`);
    }
    catch (e) {
        console.warn('⚠️ Account table check warning:', e.message || e);
    }
    try {
        await executeRaw(`ALTER TABLE \`Account\` ADD COLUMN \`accountId\` VARCHAR(191) NULL`);
    }
    catch (e) { }
    try {
        await executeRaw(`ALTER TABLE \`Account\` ADD COLUMN \`providerId\` VARCHAR(191) NULL`);
    }
    catch (e) { }
    try {
        await executeRaw(`ALTER TABLE \`Account\` ADD COLUMN \`issuer\` VARCHAR(191) NULL`);
    }
    catch (e) { }
    try {
        await executeRaw(`ALTER TABLE \`Account\` ADD COLUMN \`password\` VARCHAR(191) NULL`);
    }
    catch (e) { }
    try {
        await executeRaw(`ALTER TABLE \`Account\` ADD COLUMN \`accessToken\` TEXT NULL`);
    }
    catch (e) { }
    try {
        await executeRaw(`ALTER TABLE \`Account\` ADD COLUMN \`refreshToken\` TEXT NULL`);
    }
    catch (e) { }
    try {
        await executeRaw(`ALTER TABLE \`Account\` ADD COLUMN \`idToken\` TEXT NULL`);
    }
    catch (e) { }
    try {
        await executeRaw(`ALTER TABLE \`Account\` ADD COLUMN \`accessTokenExpiresAt\` DATETIME(3) NULL`);
    }
    catch (e) { }
    try {
        await executeRaw(`ALTER TABLE \`Account\` ADD COLUMN \`refreshTokenExpiresAt\` DATETIME(3) NULL`);
    }
    catch (e) { }
    try {
        await executeRaw(`UPDATE \`Account\` SET \`accountId\` = \`providerAccountId\` WHERE \`accountId\` IS NULL AND \`providerAccountId\` IS NOT NULL`);
    }
    catch (e) { }
    try {
        await executeRaw(`UPDATE \`Account\` SET \`providerId\` = \`provider\` WHERE \`providerId\` IS NULL AND \`provider\` IS NOT NULL`);
    }
    catch (e) { }
    try {
        await executeRaw(`
      CREATE TABLE IF NOT EXISTS \`Verification\` (
        \`id\` VARCHAR(191) NOT NULL,
        \`identifier\` VARCHAR(191) NOT NULL,
        \`value\` VARCHAR(191) NOT NULL,
        \`expiresAt\` DATETIME(3) NOT NULL,
        \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updatedAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        INDEX \`Verification_identifier_idx\` (\`identifier\`)
      ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
    `);
        console.log(`✅ Verified/Created 'Verification' table.`);
    }
    catch (e) {
        console.warn('⚠️ Verification table check warning:', e.message || e);
    }
    // Auto-heal super_admin user hayuuj0@gmail.com with password muju1212
    try {
        const { hashPassword } = await Promise.resolve().then(() => __importStar(require('better-auth/crypto')));
        const hashedPass = await hashPassword('muju1212');
        const users = await queryRaw(`SELECT id FROM \`User\` WHERE email = 'hayuuj0@gmail.com'`);
        let targetUserId;
        if (users.length === 0) {
            targetUserId = 'c' + Math.random().toString(36).substring(2, 14);
            await executeRaw(`INSERT INTO \`User\` (\`id\`, \`name\`, \`email\`, \`emailVerified\`, \`role\`, \`createdAt\`, \`updatedAt\`) VALUES (?, 'Hayatu', 'hayuuj0@gmail.com', 1, 'super_admin', NOW(), NOW())`, [targetUserId]);
            console.log('✅ Created user hayuuj0@gmail.com in database.');
        }
        else {
            targetUserId = users[0].id;
            await executeRaw(`UPDATE \`User\` SET \`role\` = 'super_admin' WHERE \`id\` = ?`, [targetUserId]);
        }
        const accounts = await queryRaw(`SELECT id FROM \`Account\` WHERE userId = ? AND providerId = 'credential'`, [targetUserId]);
        if (accounts.length === 0) {
            const accId = 'c' + Math.random().toString(36).substring(2, 14);
            await executeRaw(
            // v1.7: accountId must be userId, issuer must be 'local:credential'
            `INSERT INTO \`Account\` (\`id\`, \`userId\`, \`accountId\`, \`providerId\`, \`issuer\`, \`password\`, \`createdAt\`, \`updatedAt\`) VALUES (?, ?, ?, 'credential', 'local:credential', ?, NOW(), NOW())`, [accId, targetUserId, targetUserId, hashedPass]);
            console.log('✅ Created credential Account for hayuuj0@gmail.com with hashed password.');
        }
        else {
            await executeRaw(
            // v1.7: fix accountId to be userId, set issuer to 'local:credential', rehash password
            `UPDATE \`Account\` SET \`password\` = ?, \`accountId\` = ?, \`issuer\` = 'local:credential' WHERE userId = ? AND providerId = 'credential'`, [hashedPass, targetUserId, targetUserId]);
            console.log('✅ Updated credential Account for hayuuj0@gmail.com (password rehashed, accountId=userId, issuer=local:credential).');
        }
        // Fix ALL other credential accounts in the DB to match v1.7 format:
        // accountId must equal userId, issuer must be 'local:credential'
        await executeRaw(`UPDATE \`Account\` SET \`accountId\` = \`userId\`, \`issuer\` = 'local:credential' WHERE \`providerId\` = 'credential' AND (\`issuer\` IS NULL OR \`issuer\` != 'local:credential' OR \`accountId\` != \`userId\`)`);
        console.log('✅ Migrated all credential accounts to v1.7 format (accountId=userId, issuer=local:credential).');
    }
    catch (e) {
        console.warn('⚠️ User account auto-healing warning:', e.message || e);
    }
    // 1b. Create Leader Table
    try {
        await executeRaw(`
      CREATE TABLE IF NOT EXISTS \`Leader\` (
        \`id\` VARCHAR(191) NOT NULL,
        \`name\` VARCHAR(191) NOT NULL,
        \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`Leader_name_key\` (\`name\`)
      ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
    `);
        console.log(`✅ Verified/Created 'Leader' table.`);
    }
    catch (e) {
        console.warn('⚠️ Leader table check warning:', e.message || e);
    }
    // 2. Create Broker Table
    try {
        await executeRaw(`
      CREATE TABLE IF NOT EXISTS \`Broker\` (
        \`id\` VARCHAR(191) NOT NULL,
        \`name\` VARCHAR(191) NOT NULL,
        \`isLocked\` TINYINT(1) NOT NULL DEFAULT 0,
        \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`leaderId\` VARCHAR(191) NULL,
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`Broker_name_key\` (\`name\`),
        KEY \`Broker_leaderId_fkey\` (\`leaderId\`),
        CONSTRAINT \`Broker_leaderId_fkey\` FOREIGN KEY (\`leaderId\`) REFERENCES \`Leader\` (\`id\`) ON DELETE SET NULL ON UPDATE CASCADE
      ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
    `);
        console.log(`✅ Verified/Created 'Broker' table.`);
    }
    catch (e) {
        console.warn('⚠️ Broker table check warning:', e.message || e);
    }
    // 3. Add flaggedAt to Candidate Table if it doesn't exist
    try {
        const columns = await queryRaw(`SHOW COLUMNS FROM \`Candidate\` LIKE 'flaggedAt'`);
        if (columns.length === 0) {
            await executeRaw(`ALTER TABLE \`Candidate\` ADD COLUMN \`flaggedAt\` DATETIME(3) NULL`);
            console.log(`✅ Added 'flaggedAt' column to 'Candidate' table.`);
        }
    }
    catch (e) {
        console.warn('⚠️ Candidate table check warning (flaggedAt):', e.message || e);
    }
    // 3. Create Candidate Table
    try {
        await executeRaw(`
      CREATE TABLE IF NOT EXISTS \`Candidate\` (
        \`id\` VARCHAR(191) NOT NULL,
        \`shelfId\` VARCHAR(191) NULL,
        \`passportNumber\` VARCHAR(191) NOT NULL,
        \`surname\` VARCHAR(191) NOT NULL,
        \`givenNames\` VARCHAR(191) NOT NULL,
        \`dateOfBirth\` DATETIME(3) NOT NULL,
        \`gender\` VARCHAR(191) NOT NULL,
        \`nationality\` VARCHAR(191) NOT NULL,
        \`issuingCountry\` VARCHAR(191) NOT NULL,
        \`dateOfIssue\` DATETIME(3) NOT NULL,
        \`dateOfExpiry\` DATETIME(3) NOT NULL,
        \`placeOfBirth\` VARCHAR(191) NOT NULL,
        \`maritalStatus\` VARCHAR(191) NOT NULL,
        \`numberOfChildren\` INT NOT NULL DEFAULT 0,
        \`religion\` VARCHAR(191) NOT NULL,
        \`bloodType\` VARCHAR(191) NOT NULL,
        \`height\` VARCHAR(191) NULL,
        \`weight\` VARCHAR(191) NULL,
        \`phone\` VARCHAR(191) NULL,
        \`additionalPhones\` JSON NULL,
        \`email\` VARCHAR(191) NULL,
        \`address\` VARCHAR(191) NULL,
        \`city\` VARCHAR(191) NULL,
        \`state\` VARCHAR(191) NULL,
        \`country\` VARCHAR(191) NULL,
        \`idNumber\` VARCHAR(191) NULL,
        \`job\` VARCHAR(191) NULL,
        \`educationLevel\` VARCHAR(191) NULL,
        \`languages\` JSON NULL,
        \`workExperience\` JSON NULL,
        \`skills\` JSON NULL,
        \`medicalStatus\` VARCHAR(191) NOT NULL DEFAULT 'Pending',
        \`biometricStatus\` VARCHAR(191) NOT NULL DEFAULT 'Pending',
        \`medicalDate\` DATETIME(3) NULL,
        \`biometricDate\` DATETIME(3) NULL,
        \`knownConditions\` VARCHAR(191) NULL,
        \`cvDeadline\` DATETIME(3) NULL,
        \`emergencyContactName\` VARCHAR(191) NULL,
        \`emergencyContactRelation\` VARCHAR(191) NULL,
        \`emergencyContactPhone\` VARCHAR(191) NULL,
        \`emergencyContactAddress\` VARCHAR(191) NULL,
        \`passportImageUrl\` VARCHAR(191) NULL,
        \`facePhotoUrl\` VARCHAR(191) NULL,
        \`fullBodyPhotoUrl\` VARCHAR(191) NULL,
        \`cocDocumentUrl\` LONGTEXT NULL,
        \`medicalDocumentUrl\` VARCHAR(191) NULL,
        \`candidateIdImageUrl\` LONGTEXT NULL,
        \`relativeIdImageUrl\` LONGTEXT NULL,
        \`labourIdUrl\` LONGTEXT NULL,
        \`isRequested\` TINYINT(1) NOT NULL DEFAULT 0,
        \`visaOrContractNumber\` VARCHAR(191) NULL,
        \`isFlagged\` TINYINT(1) NOT NULL DEFAULT 0,
        \`flaggedAt\` DATETIME(3) NULL,
        \`Youtube_URL\` VARCHAR(191) NULL,
        \`quickVideoUrl\` LONGTEXT NULL,
        \`registeredAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`status\` VARCHAR(191) NOT NULL DEFAULT 'pending',
        \`visaSelected\` TINYINT(1) NOT NULL DEFAULT 0,
        \`visaDate\` DATETIME(3) NULL,
        \`salary\` VARCHAR(191) NULL DEFAULT '1000SR',
        \`agency\` VARCHAR(191) NULL DEFAULT 'daera',
        \`brokerId\` VARCHAR(191) NULL,
        \`registeredById\` VARCHAR(191) NULL,
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`Candidate_passportNumber_key\` (\`passportNumber\`),
        INDEX \`Candidate_passportNumber_idx\` (\`passportNumber\`),
        INDEX \`Candidate_nationality_idx\` (\`nationality\`),
        FOREIGN KEY (\`brokerId\`) REFERENCES \`Broker\`(\`id\`) ON DELETE SET NULL ON UPDATE CASCADE,
        FOREIGN KEY (\`registeredById\`) REFERENCES \`User\`(\`id\`) ON DELETE SET NULL ON UPDATE CASCADE
      ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
    `);
        console.log(`✅ Verified/Created 'Candidate' table.`);
    }
    catch (e) {
        console.warn('⚠️ Candidate table check warning:', e.message || e);
    }
    // 4. Create QuickRegistration Table
    try {
        await executeRaw(`
      CREATE TABLE IF NOT EXISTS \`QuickRegistration\` (
        \`id\` VARCHAR(191) NOT NULL,
        \`passportNumber\` VARCHAR(191) NOT NULL,
        \`passportType\` VARCHAR(191) NOT NULL DEFAULT 'original',
        \`surname\` VARCHAR(191) NOT NULL,
        \`givenNames\` VARCHAR(191) NOT NULL,
        \`dateOfBirth\` VARCHAR(191) NULL,
        \`gender\` VARCHAR(191) NULL,
        \`nationality\` VARCHAR(191) NULL,
        \`dateOfExpiry\` VARCHAR(191) NULL,
        \`issuingCountry\` VARCHAR(191) NULL,
        \`placeOfBirth\` VARCHAR(191) NULL,
        \`educationLevel\` VARCHAR(191) NULL,
        \`jobExperience\` LONGTEXT NULL,
        \`maritalStatus\` VARCHAR(191) NULL,
        \`numberOfChildren\` INT NOT NULL DEFAULT 0,
        \`passportImageUrl\` LONGTEXT NULL,
        \`religion\` VARCHAR(191) NULL,
        \`relativePhones\` JSON NULL,
        \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`verificationStatus\` VARCHAR(191) NOT NULL DEFAULT 'pending',
        \`musanedCvUrl\` LONGTEXT NULL,
        \`verificationNotes\` VARCHAR(191) NULL,
        \`verifiedAt\` DATETIME(3) NULL,
        \`promotedAt\` DATETIME(3) NULL,
        \`promotedCandidateId\` VARCHAR(191) NULL,
        \`cocDocumentUrl\` LONGTEXT NULL,
        \`labourIdUrl\` LONGTEXT NULL,
        \`candidateIdImageUrl\` LONGTEXT NULL,
        \`relativeIdImageUrl\` LONGTEXT NULL,
        \`agency\` VARCHAR(191) NULL DEFAULT 'daera',
        \`videoUrl\` VARCHAR(500) NULL,
        \`brokerId\` VARCHAR(191) NULL,
        PRIMARY KEY (\`id\`),
        INDEX \`QuickRegistration_createdAt_idx\` (\`createdAt\`),
        INDEX \`QuickRegistration_brokerId_idx\` (\`brokerId\`),
        FOREIGN KEY (\`brokerId\`) REFERENCES \`Broker\`(\`id\`) ON DELETE SET NULL ON UPDATE CASCADE
      ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
    `);
        console.log(`✅ Verified/Created 'QuickRegistration' table.`);
    }
    catch (e) {
        console.warn('⚠️ QuickRegistration table check warning:', e.message || e);
    }
    // 5. Create GeneratedCV Table
    try {
        await executeRaw(`
      CREATE TABLE IF NOT EXISTS \`GeneratedCV\` (
        \`id\` VARCHAR(191) NOT NULL,
        \`candidateId\` VARCHAR(191) NOT NULL,
        \`templateId\` VARCHAR(191) NOT NULL,
        \`facePhotoUrl\` TEXT NULL,
        \`fullBodyPhotoUrl\` TEXT NULL,
        \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updatedAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        \`templateAssignedAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        INDEX \`GeneratedCV_templateId_idx\` (\`templateId\`),
        INDEX \`GeneratedCV_candidateId_idx\` (\`candidateId\`),
        FOREIGN KEY (\`candidateId\`) REFERENCES \`Candidate\`(\`id\`) ON DELETE CASCADE ON UPDATE CASCADE
      ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
    `);
        await ensureGeneratedCvTemplateAssignedAtColumn();
        console.log(`✅ Verified/Created 'GeneratedCV' table.`);
    }
    catch (e) {
        console.warn('⚠️ GeneratedCV table check warning:', e.message || e);
    }
    // 6. Create Notification Table
    try {
        await executeRaw(`
      CREATE TABLE IF NOT EXISTS \`Notification\` (
        \`id\` VARCHAR(191) NOT NULL,
        \`title\` VARCHAR(191) NOT NULL,
        \`message\` VARCHAR(191) NOT NULL,
        \`isRead\` TINYINT(1) NOT NULL DEFAULT 0,
        \`candidateId\` VARCHAR(191) NULL,
        \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        INDEX \`Notification_createdAt_idx\` (\`createdAt\`),
        INDEX \`Notification_isRead_idx\` (\`isRead\`)
      ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
    `);
        console.log(`✅ Verified/Created 'Notification' table.`);
    }
    catch (e) {
        console.warn('⚠️ Notification table check warning:', e.message || e);
    }
    // 7. Create/Heal PreRegisteredVideo Table
    try {
        let hasPassportNumber = false;
        let hasFacePhoto = false;
        let hasFullBodyPhoto = false;
        let hasFullName = false;
        try {
            const columns = await queryRaw(`SHOW COLUMNS FROM \`PreRegisteredVideo\``);
            hasPassportNumber = columns.some(c => c.Field === 'passportNumber');
            hasFacePhoto = columns.some(c => c.Field === 'facePhotoUrl');
            hasFullBodyPhoto = columns.some(c => c.Field === 'fullBodyPhotoUrl');
            hasFullName = columns.some(c => c.Field === 'fullName');
        }
        catch (_) {
            // Table doesn't exist yet
        }
        if (hasFullName) {
            try {
                await executeRaw(`ALTER TABLE \`PreRegisteredVideo\` DROP INDEX \`PreRegisteredVideo_fullName_key\``);
            }
            catch (_) { }
            try {
                await executeRaw(`ALTER TABLE \`PreRegisteredVideo\` CHANGE COLUMN \`fullName\` \`passportNumber\` VARCHAR(191) NOT NULL`);
                await executeRaw(`ALTER TABLE \`PreRegisteredVideo\` ADD UNIQUE KEY \`PreRegisteredVideo_passportNumber_key\` (\`passportNumber\`)`);
                console.log(`✅ Successfully updated PreRegisteredVideo table: renamed 'fullName' to 'passportNumber' and made it unique.`);
                hasPassportNumber = true;
            }
            catch (e) {
                console.warn('⚠️ PreRegisteredVideo migration warning:', e.message || e);
            }
        }
        else if (!hasPassportNumber) {
            await executeRaw(`
        CREATE TABLE IF NOT EXISTS \`PreRegisteredVideo\` (
          \`id\` VARCHAR(191) NOT NULL,
          \`passportNumber\` VARCHAR(191) NOT NULL,
          \`videoUrl\` TEXT NOT NULL,
          \`facePhotoUrl\` TEXT NULL,
          \`fullBodyPhotoUrl\` TEXT NULL,
          \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
          PRIMARY KEY (\`id\`),
          UNIQUE KEY \`PreRegisteredVideo_passportNumber_key\` (\`passportNumber\`)
        ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
      `);
            console.log(`✅ Verified/Created 'PreRegisteredVideo' table.`);
            hasPassportNumber = true;
            hasFacePhoto = true;
            hasFullBodyPhoto = true;
        }
        if (hasPassportNumber) {
            if (!hasFacePhoto) {
                try {
                    await executeRaw(`ALTER TABLE \`PreRegisteredVideo\` ADD COLUMN \`facePhotoUrl\` TEXT NULL`);
                    console.log(`✅ Successfully added column 'facePhotoUrl' to PreRegisteredVideo table.`);
                }
                catch (_) { }
            }
            if (!hasFullBodyPhoto) {
                try {
                    await executeRaw(`ALTER TABLE \`PreRegisteredVideo\` ADD COLUMN \`fullBodyPhotoUrl\` TEXT NULL`);
                    console.log(`✅ Successfully added column 'fullBodyPhotoUrl' to PreRegisteredVideo table.`);
                }
                catch (_) { }
            }
        }
    }
    catch (e) {
        console.warn('⚠️ PreRegisteredVideo table self-healing warning:', e.message || e);
    }
    // 8. Create Invoice Table
    try {
        await executeRaw(`
      CREATE TABLE IF NOT EXISTS \`Invoice\` (
        \`id\` VARCHAR(191) NOT NULL,
        \`candidateId\` VARCHAR(191) NOT NULL,
        \`lmisQrCodeUrl\` TEXT NOT NULL,
        \`insuranceUrl\` TEXT NOT NULL,
        \`ticketUrl\` TEXT NOT NULL,
        \`price\` VARCHAR(191) NOT NULL,
        \`isDelivered\` TINYINT(1) NOT NULL DEFAULT 0,
        \`deployedDate\` DATETIME(3) NULL,
        \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updatedAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        INDEX \`Invoice_candidateId_idx\` (\`candidateId\`),
        FOREIGN KEY (\`candidateId\`) REFERENCES \`Candidate\`(\`id\`) ON DELETE CASCADE ON UPDATE CASCADE
      ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
    `);
        console.log(`✅ Verified/Created 'Invoice' table.`);
    }
    catch (e) {
        console.warn('⚠️ Invoice table check warning:', e.message || e);
    }
    // 9. Create Passport Table
    try {
        try {
            const cols = await queryRaw('SHOW COLUMNS FROM `Passport`');
            const hasShelfNo = cols.some(c => c.Field === 'shelfNo');
            if (!hasShelfNo) {
                console.log('🔄 Old Passport table detected. Recreating to match new schema...');
                await executeRaw('DROP TABLE IF EXISTS `Passport`');
            }
        }
        catch (_) { }
        await executeRaw(`
      CREATE TABLE IF NOT EXISTS \`Passport\` (
        \`id\` VARCHAR(191) NOT NULL,
        \`shelfNo\` VARCHAR(191) NOT NULL,
        \`fullName\` VARCHAR(191) NOT NULL,
        \`passportNumber\` VARCHAR(191) NOT NULL,
        \`brokerName\` VARCHAR(255) NULL,
        \`passportImageUrl\` LONGTEXT NULL,
        \`status\` VARCHAR(191) NOT NULL DEFAULT 'Available',
        \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updatedAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`Passport_passportNumber_key\` (\`passportNumber\`),
        INDEX \`Passport_passportNumber_idx\` (\`passportNumber\`),
        INDEX \`Passport_status_idx\` (\`status\`)
      ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
    `);
        console.log(`✅ Verified/Created 'Passport' table.`);
    }
    catch (e) {
        console.warn('⚠️ Passport table check warning:', e.message || e);
    }
    // 10. Create RolePermission & SystemRole Tables
    try {
        await executeRaw(`
      CREATE TABLE IF NOT EXISTS \`RolePermission\` (
        \`role\` VARCHAR(64) NOT NULL,
        \`allowedRoutes\` JSON NOT NULL,
        \`accessModes\` JSON NULL,
        \`updatedAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`role\`)
      ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
    `);
        await executeRaw(`ALTER TABLE \`RolePermission\` ADD COLUMN \`accessModes\` JSON NULL`).catch(() => { });
        const { ensureRoleTablesInitialized } = await Promise.resolve().then(() => __importStar(require('./role-permissions')));
        await ensureRoleTablesInitialized();
        console.log(`✅ Verified/Created 'RolePermission' and 'SystemRole' tables.`);
    }
    catch (e) {
        console.warn('⚠️ RolePermission/SystemRole table check warning:', e.message || e);
    }
    const candidateColumns = [
        { name: 'registeredById', type: 'VARCHAR(191) NULL' },
        { name: 'visaDate', type: 'DATETIME(3) NULL' },
        { name: 'salary', type: "VARCHAR(191) NULL DEFAULT '1000SR'" },
        { name: 'quickVideoUrl', type: 'LONGTEXT NULL' },
        { name: 'cocDocumentUrl', type: 'LONGTEXT NULL' },
        { name: 'labourIdUrl', type: 'LONGTEXT NULL' },
        { name: 'candidateIdImageUrl', type: 'LONGTEXT NULL' },
        { name: 'relativeIdImageUrl', type: 'LONGTEXT NULL' },
        { name: 'deployedDate', type: 'DATETIME(3) NULL' },
        { name: 'isLocked', type: 'TINYINT(1) NOT NULL DEFAULT 0' },
        { name: 'allowVideo', type: 'TINYINT(1) NOT NULL DEFAULT 0' },
        { name: 'embassyIssue', type: "VARCHAR(191) NOT NULL DEFAULT 'No'" },
        { name: 'cocStatus', type: "VARCHAR(191) NOT NULL DEFAULT 'No'" },
        { name: 'tasheerStatus', type: "VARCHAR(191) NOT NULL DEFAULT 'No'" },
        { name: 'wakalaStatus', type: "VARCHAR(191) NOT NULL DEFAULT 'Unpaid'" },
        { name: 'qrCodeStatus', type: "VARCHAR(191) NOT NULL DEFAULT 'No'" },
        { name: 'selectedType', type: "VARCHAR(191) NOT NULL DEFAULT 'Private'" },
        { name: 'travelDate', type: 'DATETIME(3) NULL' },
        { name: 'agencyStatus', type: "VARCHAR(191) NOT NULL DEFAULT 'Under Process'" },
        { name: 'agencySelected', type: 'TINYINT(1) NOT NULL DEFAULT 0' },
        { name: 'deploymentCountry', type: 'VARCHAR(191) NULL' },
        { name: 'price', type: 'VARCHAR(191) NULL' },
        { name: 'laborID', type: 'VARCHAR(191) NULL' }
    ];
    for (const col of candidateColumns) {
        try {
            await executeRaw(`ALTER TABLE \`Candidate\` ADD COLUMN \`${col.name}\` ${col.type}`);
            console.log(`✅ Successfully added column '${col.name}' to Candidate table.`);
        }
        catch (e) {
            const msg = e.message || String(e);
            if (!msg.includes('Duplicate column') && !msg.includes('already exists')) {
                console.warn(`⚠️ Candidate column fallback update warning for '${col.name}':`, msg);
            }
        }
    }
    const quickRegColumns = [
        { name: 'passportType', type: "VARCHAR(191) NULL DEFAULT 'original'" },
        { name: 'verificationStatus', type: "VARCHAR(191) NOT NULL DEFAULT 'pending'" },
        { name: 'musanedCvUrl', type: 'LONGTEXT NULL' },
        { name: 'verificationNotes', type: 'VARCHAR(191) NULL' },
        { name: 'verifiedAt', type: 'DATETIME(3) NULL' },
        { name: 'rejectedAt', type: 'DATETIME(3) NULL' },
        { name: 'rejectedById', type: 'VARCHAR(191) NULL' },
        { name: 'resubmittedAt', type: 'DATETIME(3) NULL' },
        { name: 'promotedAt', type: 'DATETIME(3) NULL' },
        { name: 'promotedCandidateId', type: 'VARCHAR(191) NULL' },
        { name: 'cocDocumentUrl', type: 'LONGTEXT NULL' },
        { name: 'labourIdUrl', type: 'LONGTEXT NULL' },
        { name: 'candidateIdImageUrl', type: 'LONGTEXT NULL' },
        { name: 'relativeIdImageUrl', type: 'LONGTEXT NULL' },
        { name: 'videoUrl', type: 'VARCHAR(500) NULL' },
        { name: 'registeredById', type: 'VARCHAR(191) NULL' },
        { name: 'languages', type: 'JSON NULL' },
        { name: 'allowVideo', type: 'TINYINT(1) NOT NULL DEFAULT 0' },
        { name: 'deploymentCountry', type: 'VARCHAR(191) NULL' },
        { name: 'laborID', type: 'VARCHAR(191) NULL' }
    ];
    for (const col of quickRegColumns) {
        try {
            await executeRaw(`ALTER TABLE \`QuickRegistration\` ADD COLUMN \`${col.name}\` ${col.type}`);
            console.log(`✅ Successfully added column '${col.name}' to QuickRegistration table.`);
        }
        catch (e) {
            const msg = e.message || String(e);
            if (!msg.includes('Duplicate column') && !msg.includes('already exists')) {
                console.warn(`⚠️ QuickRegistration column fallback update warning for '${col.name}':`, msg);
            }
        }
    }
    const passportColumns = [
        { name: 'brokerName', type: 'VARCHAR(255) NULL' },
    ];
    for (const col of passportColumns) {
        try {
            await executeRaw(`ALTER TABLE \`Passport\` ADD COLUMN \`${col.name}\` ${col.type}`);
            console.log(`✅ Successfully added column '${col.name}' to Passport table.`);
        }
        catch (e) {
            const msg = e.message || String(e);
            if (!msg.includes('Duplicate column') && !msg.includes('already exists')) {
                console.warn(`⚠️ Passport column fallback update warning for '${col.name}':`, msg);
            }
        }
    }
    // Auto-migration for candidate video paths using Drizzle
    try {
        console.log('🔄 Running auto-migration for existing candidates with missing videos...');
        const candidates = await queryRaw(`SELECT id, passportNumber, quickVideoUrl, Youtube_URL FROM \`Candidate\` WHERE quickVideoUrl IS NULL OR quickVideoUrl = '' OR Youtube_URL IS NULL OR Youtube_URL = ''`);
        console.log(`🔍 Found ${candidates.length} candidates with missing video fields to check.`);
        let migrationCount = 0;
        for (const cand of candidates) {
            if (!cand.passportNumber)
                continue;
            const quickRegs = await db_1.db
                .select({ videoUrl: db_1.quickRegistration.videoUrl })
                .from(db_1.quickRegistration)
                .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(db_1.quickRegistration.passportNumber, cand.passportNumber), (0, drizzle_orm_1.isNotNull)(db_1.quickRegistration.videoUrl)))
                .limit(1);
            const quickReg = quickRegs[0];
            if (quickReg && quickReg.videoUrl) {
                const isLocalVideo = quickReg.videoUrl.startsWith('/uploads');
                if (isLocalVideo) {
                    await executeRaw(`UPDATE \`Candidate\` SET \`quickVideoUrl\` = ? WHERE \`id\` = ?`, [quickReg.videoUrl, cand.id]);
                }
                else {
                    await executeRaw(`UPDATE \`Candidate\` SET \`Youtube_URL\` = ? WHERE \`id\` = ?`, [quickReg.videoUrl, cand.id]);
                }
                migrationCount++;
            }
        }
        if (migrationCount > 0) {
            console.log(`✅ Successfully auto-migrated video paths for ${migrationCount} existing candidates!`);
        }
        else {
            console.log('ℹ️ No existing candidate videos needed migration.');
        }
    }
    catch (migErr) {
        console.warn('⚠️ Auto-migration of existing candidate videos failed:', migErr.message || migErr);
    }
    // Keep QuickRegistration.registeredById and Candidate.registeredById strictly separate
    // (QuickRegistration tracks the Entry registrar; Candidate tracks the Personal Info registrar).
    // Backfill candidate laborID & labourIdUrl from QuickRegistration
    try {
        console.log('🔄 Running auto-backfill of laborID and labourIdUrl for Candidate records...');
        const [result] = await db_1.pool.query(`
      UPDATE \`Candidate\` c 
      INNER JOIN \`QuickRegistration\` q ON UPPER(TRIM(c.passportNumber)) = UPPER(TRIM(q.passportNumber)) 
      SET c.laborID = q.laborID 
      WHERE (c.laborID IS NULL OR c.laborID = '') AND (q.laborID IS NOT NULL AND q.laborID != '')
    `);
        const count1 = result?.affectedRows || 0;
        const [result2] = await db_1.pool.query(`
      UPDATE \`Candidate\` c 
      INNER JOIN \`QuickRegistration\` q ON q.promotedCandidateId = c.id 
      SET c.laborID = q.laborID 
      WHERE (c.laborID IS NULL OR c.laborID = '') AND (q.laborID IS NOT NULL AND q.laborID != '')
    `);
        const count2 = result2?.affectedRows || 0;
        const [result3] = await db_1.pool.query(`
      UPDATE \`Candidate\` c 
      INNER JOIN \`QuickRegistration\` q ON UPPER(TRIM(c.passportNumber)) = UPPER(TRIM(q.passportNumber)) 
      SET c.labourIdUrl = q.labourIdUrl 
      WHERE (c.labourIdUrl IS NULL OR c.labourIdUrl = '') AND (q.labourIdUrl IS NOT NULL AND q.labourIdUrl != '')
    `);
        const count3 = result3?.affectedRows || 0;
        if (count1 + count2 > 0) {
            console.log(`✅ Successfully backfilled laborID for ${count1 + count2} Candidate records!`);
        }
        else {
            console.log('ℹ️ No Candidate records needed laborID backfilling.');
        }
        if (count3 > 0) {
            console.log(`✅ Successfully backfilled labourIdUrl for ${count3} Candidate records!`);
        }
    }
    catch (laborBackfillErr) {
        console.warn('⚠️ Auto-backfill of candidate laborID failed:', laborBackfillErr.message || laborBackfillErr);
    }
    // Ensure AppSetting table exists (used for persisting deleted default-leader markers & config)
    try {
        await executeRaw(`
      CREATE TABLE IF NOT EXISTS \`AppSetting\` (
        \`key\` VARCHAR(191) NOT NULL,
        \`value\` TEXT NULL,
        \`updatedAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`key\`)
      ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
    `);
    }
    catch (settingErr) {
        console.warn('⚠️ Could not verify AppSetting table:', settingErr.message || settingErr);
    }
    try {
        await executeRaw(`ALTER TABLE \`Broker\` DROP INDEX \`Broker_name_key\``);
        console.log('✅ Dropped single-column unique index Broker_name_key to allow same broker under different leaders.');
    }
    catch (_) { }
    try {
        await executeRaw(`ALTER TABLE \`Broker\` ADD UNIQUE KEY \`Broker_name_leaderId_key\` (\`name\`, \`leaderId\`)`);
        console.log('✅ Ensured composite unique index Broker_name_leaderId_key (name, leaderId).');
    }
    catch (_) { }
    try {
        const { ensureCvCountriesInitialized } = await Promise.resolve().then(() => __importStar(require('./cv-countries')));
        await ensureCvCountriesInitialized();
        console.log('✅ Verified/Seeded DeploymentCountry & CvTemplateCountry tables.');
    }
    catch (countryErr) {
        console.warn('⚠️ DeploymentCountry check warning:', countryErr.message || countryErr);
    }
    // Sync Candidate.salary with experience status (1200SR if experienced, 1000SR if not experienced)
    try {
        const { resolveCandidateSalary } = await Promise.resolve().then(() => __importStar(require('./cvHelpers')));
        const [salRows] = await executeRaw(`SELECT \`id\`, \`salary\`, \`workExperience\`, \`nationality\` FROM \`Candidate\``);
        if (Array.isArray(salRows) && salRows.length > 0) {
            let updatedSalCount = 0;
            for (const row of salRows) {
                const expected = resolveCandidateSalary(row, 'SR');
                const current = String(row.salary || '').trim();
                if (current !== expected) {
                    await executeRaw('UPDATE `Candidate` SET `salary` = ? WHERE `id` = ?', [expected, row.id]);
                    updatedSalCount++;
                }
            }
            if (updatedSalCount > 0) {
                console.log(`✅ Synced experience-based salary (1200SR/1000SR) for ${updatedSalCount} Candidate record(s).`);
            }
        }
    }
    catch (salErr) {
        console.warn('⚠️ Experience-based salary sync warning:', salErr.message || salErr);
    }
    // Normalize any legacy 'P-001' Passport Only shelf numbers to 5-digit '00001' format
    try {
        await executeRaw(`UPDATE \`Passport\` SET \`shelfNo\` = LPAD(SUBSTRING(\`shelfNo\`, 3), 5, '0') WHERE \`shelfNo\` LIKE 'P-%'`);
    }
    catch (_) { }
    console.log('✅ Database self-healing complete.');
}
