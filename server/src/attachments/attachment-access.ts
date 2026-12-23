/**
 * Who may do what with a file (plan 16, 5.3). Pure. A file follows its home
 * record's module. Nothing may be changed on an archived record or a converted
 * lead (`homeReadOnly`); otherwise Edit on the home's module is needed.
 * Rename: the uploader, or someone with Delete. Delete: only a holder of
 * Delete; having uploaded the file gives no right to delete it.
 */
import { hasPermission } from '../common/authorization/has-permission';
import type { AuthUser } from '../common/types/auth-user';
import { fileModuleOf, type AttachmentEntity } from './attachment-homes';

type ActionUser = Pick<AuthUser, 'id' | 'companyRole' | 'permissions'>;

/** Whether the person may rename a file whose home they can already change. */
export function mayRename(
  user: ActionUser,
  home: AttachmentEntity,
  uploadedById: string,
): boolean {
  return (
    uploadedById === user.id ||
    hasPermission(user, fileModuleOf(home), 'delete')
  );
}

/** Whether the person may delete a file whose home they can already change. */
export function mayDeleteFile(
  user: ActionUser,
  home: AttachmentEntity,
): boolean {
  return hasPermission(user, fileModuleOf(home), 'delete');
}

export function attachmentActions(
  user: ActionUser,
  home: AttachmentEntity,
  uploadedById: string,
  homeReadOnly: boolean,
): { rename: boolean; delete: boolean } {
  const canChange =
    !homeReadOnly && hasPermission(user, fileModuleOf(home), 'edit');
  return {
    rename: canChange && mayRename(user, home, uploadedById),
    delete: canChange && mayDeleteFile(user, home),
  };
}
