export interface RequestUser {
  id: string;
  email: string;
  role: 'user' | 'admin';
}
