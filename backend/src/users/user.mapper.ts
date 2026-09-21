export interface PublicUser {
  id: string;
  email: string;
  name: string;
  language: string;
  avatarUrl: string | null;
  phone: string | null;
  messagePermission: 'everyone' | 'nobody';
  defaultModelId: string | null;
  createdAt: Date;
}

export function toPublicUser(user: {
  id: string;
  email: string;
  name: string;
  language: string;
  avatarKey: string | null;
  phone: string | null;
  messagePermission: 'everyone' | 'nobody';
  defaultModelId: string | null;
  createdAt: Date;
}): PublicUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    language: user.language,
    avatarUrl: user.avatarKey ? `/users/${user.id}/avatar` : null,
    phone: user.phone,
    messagePermission: user.messagePermission,
    defaultModelId: user.defaultModelId,
    createdAt: user.createdAt,
  };
}
