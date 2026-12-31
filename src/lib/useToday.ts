import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { today } from '../domain/dates';

/** Today's date, kept right when the app is reopened after midnight. */
export function useToday() {
  const [day, setDay] = useState(today);
  useEffect(() => {
    const check = () => setDay(today());
    const sub = AppState.addEventListener('change', check);
    const timer = setInterval(check, 60_000);
    return () => { sub.remove(); clearInterval(timer); };
  }, []);
  return day;
}
