import type { Asset, Notice, RequestItem } from '../types';

export const demoAssets: Asset[] = [
  { id: 'AST-0248', name: 'MacBook Air 13”', category: 'Notebook', detail: 'Apple · Serie C02X-84M1', icon: '▣', status: 'Asignado' },
  { id: 'AST-0316', name: 'Monitor UltraWide 24”', category: 'Monitor', detail: 'LG · Serie LG24-7710', icon: '▤', status: 'Asignado' },
  { id: 'AST-0392', name: 'Auriculares USB', category: 'Periférico', detail: 'Logitech · Serie H390-552', icon: '♬', status: 'Asignado' },
];

export const demoRequests: RequestItem[] = [
  { id: 'SOL-0184', title: 'Instalación de software', category: 'Software', date: 'Hoy · 09:42', status: 'En revisión', icon: '⌘' },
  { id: 'SOL-0179', title: 'Problema con conexión VPN', category: 'Conectividad', date: 'Ayer · 16:18', status: 'En curso', icon: '⌁' },
  { id: 'SOL-0162', title: 'Acceso a carpeta compartida', category: 'Accesos', date: '12 oct · 11:05', status: 'Resuelta', icon: '↗' },
];

export const initialNotices: Notice[] = [
  { id: 'N-01', title: 'Tu solicitud está en curso', description: 'SOL-0179 · Problema con conexión VPN', time: 'Hace 35 min', icon: '↻', read: false },
  { id: 'N-02', title: 'Activo asignado correctamente', description: 'AST-0392 · Auriculares USB', time: 'Ayer', icon: '▣', read: false },
  { id: 'N-03', title: 'Solicitud resuelta', description: 'SOL-0162 · Acceso a carpeta compartida', time: '12 oct', icon: '✓', read: true },
];
