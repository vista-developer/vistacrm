-- Junk: spam, fake details or a wrong number. No reason is stored.
ALTER TYPE "LeadStatus" ADD VALUE 'JUNK' BEFORE 'CONVERTED';
