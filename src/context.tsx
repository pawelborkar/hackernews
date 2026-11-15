import { createContext, useContext } from 'solid-js';
import type { AppModel } from './model';
export const AppContext = createContext<AppModel>();
export function useApp() {
  const app = useContext(AppContext);
  if (!app) throw new Error('App context is unavailable');
  return app;
}
