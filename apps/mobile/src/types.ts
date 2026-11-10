export type Screen = 'login' | 'home' | 'assets' | 'requests' | 'notifications' | 'profile';
export type Tab = 'home' | 'assets' | 'requests' | 'notifications';
export type RequestStatus = 'En revisión' | 'En curso' | 'Resuelta';
export type AssetStatus = 'Asignado' | 'En mantenimiento';

export type Asset = {
  id: string;
  name: string;
  category: string;
  detail: string;
  icon: string;
  status: AssetStatus;
};

export type RequestItem = {
  id: string;
  title: string;
  category: string;
  date: string;
  status: RequestStatus;
  icon: string;
};

export type Notice = {
  id: string;
  title: string;
  description: string;
  time: string;
  icon: string;
  read: boolean;
};
