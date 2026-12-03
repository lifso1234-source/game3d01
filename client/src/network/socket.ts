import { io } from 'socket.io-client';

export const SERVER_URL = import.meta.env.VITE_SERVER_URL || 'http://localhost:3001';

export interface AuthUser {
  id: number;
  username: string;
  kills: number;
  deaths: number;
}

export const socket = io(SERVER_URL, {
  transports: ['websocket'],
  autoConnect: false,
});

export async function enterWithUsername(
  username: string
): Promise<{ token: string; user: AuthUser }> {
  const res = await fetch(`${SERVER_URL}/auth/enter`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Could not enter arena');
  }

  localStorage.setItem('pixele_token', data.token);
  localStorage.setItem('pixele_user', JSON.stringify(data.user));
  return data;
}

export function connectSocketWithToken(token: string): void {
  socket.auth = { token };
  if (!socket.connected) {
    socket.connect();
  }
}

export function logoutPlayer(): void {
  localStorage.removeItem('pixele_token');
  localStorage.removeItem('pixele_user');
  if (socket.connected) {
    socket.disconnect();
  }
}