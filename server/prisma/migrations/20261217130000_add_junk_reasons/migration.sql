-- Kinds of junk lead. The reason column is shared by Unqualified and Junk.
ALTER TYPE "LeadUnqualifiedReason" ADD VALUE 'SPAM' BEFORE 'OTHER';
ALTER TYPE "LeadUnqualifiedReason" ADD VALUE 'JOB_SEEKER' BEFORE 'OTHER';
ALTER TYPE "LeadUnqualifiedReason" ADD VALUE 'COMPETITOR' BEFORE 'OTHER';
ALTER TYPE "LeadUnqualifiedReason" ADD VALUE 'AFFILIATE' BEFORE 'OTHER';
