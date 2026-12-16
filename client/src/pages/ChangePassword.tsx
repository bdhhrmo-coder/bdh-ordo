// Change password — required at first sign-in, also available from the user menu.
import { KeyRound } from 'lucide-react';
import { useState } from 'react';
import { Field, Modal, inputCls } from '../components/ui';
import { api } from '../lib/api';
import { useSession } from '../lib/session';
import { BTN_P, BTN_S, MUTED } from '../lib/ui';

export default function ChangePassword({ forced, onClose }: { forced?: boolean; onClose: () => void }) {
  const { me, setMe, toast } = useSession();
  const [f, setF] = useState({ current: '', next: '', again: '' });
  const [error, setError] = useState('');
  const save = async () => {
    if (f.next !== f.again) return setError('The new passwords do not match.');
    try {
      await api('POST', '/auth/change-password', { current: f.current, next: f.next });
      if (me) setMe({ ...me, must_change_password: false });
      toast('Password changed'); onClose();
    } catch (e) { setError((e as Error).message); }
  };
  return (
    <Modal title={forced ? 'Set your own password' : 'Change password'} onClose={forced ? () => undefined : onClose}
      footer={<>{!forced && <button className={BTN_S} onClick={onClose}>Cancel</button>}<button className={BTN_P} onClick={save}><KeyRound className="w-4 h-4" />Save password</button></>}>
      {forced && <p className={`text-sm ${MUTED}`}>You signed in with a temporary password. Choose your own before continuing.</p>}
      <Field label="Current (or temporary) password"><input type="password" className={inputCls()} value={f.current} onChange={e => setF({ ...f, current: e.target.value })} autoComplete="current-password" /></Field>
      <Field label="New password" hint="At least 8 characters, with letters and numbers"><input type="password" className={inputCls()} value={f.next} onChange={e => setF({ ...f, next: e.target.value })} autoComplete="new-password" /></Field>
      <Field label="Repeat new password"><input type="password" className={inputCls()} value={f.again} onChange={e => setF({ ...f, again: e.target.value })} autoComplete="new-password" /></Field>
      {error && <p role="alert" className="text-sm text-rose-700 dark:text-rose-400">{error}</p>}
    </Modal>
  );
}
