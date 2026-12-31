import { useEffect, useState } from 'react';
import { setBodyWeight } from '../db/settings';
import { relativeDayInline, type Day } from '../domain/dates';
import { formatWeight, parseNumber, toKg } from '../domain/units';
import { useData } from '../lib/data';
import { dataChanged } from '../lib/live';
import { Sheet } from './overlays';
import { Button, Field } from './ui';

export function WeighIn({ open, onClose, day, current }: { open: boolean; onClose: () => void; day: Day; current: number | null }) {
  const { db, settings: { unit } } = useData();
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (open) { setText(''); setError(null); } }, [open]);
  const save = async () => {
    const n = parseNumber(text);
    const kg = n == null ? null : toKg(n, unit);
    if (kg == null || kg < 20 || kg > 400) { setError(`Enter your weight in ${unit}.`); return; }
    await setBodyWeight(db, day, kg);
    dataChanged();
    onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} title="Weigh in">
      <Field label={`Weight for ${relativeDayInline(day)}`} suffix={unit} value={text} onChangeText={setText} error={error} autoFocus keyboardType="decimal-pad"
        placeholder={current ? formatWeight(current, unit, 1) : undefined} onSubmitEditing={() => void save()} />
      <Button label="Save weight" onPress={() => void save()} />
    </Sheet>
  );
}
