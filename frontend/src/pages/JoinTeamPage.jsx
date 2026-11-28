import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Users, CheckCircle2 } from 'lucide-react';
import api, { extractErrorMessage } from '../services/api';
import { useToast } from '../context/ToastContext';

export default function JoinTeamPage() {
  const [searchParams] = useSearchParams();
  const [token, setToken] = useState(searchParams.get('token') || '');
  const [loading, setLoading] = useState(false);
  const { toast } = useToast();
  const navigate = useNavigate();

  useEffect(() => {
    const paramToken = searchParams.get('token');
    if (paramToken) setToken(paramToken);
  }, [searchParams]);

  const handleJoin = async (e) => {
    e.preventDefault();
    if (!token.trim()) return;
    setLoading(true);
    try {
      const { data } = await api.post('/teams/join', { token: token.trim() });
      toast(`Joined team "${data.name}"!`, 'success');
      navigate('/teams');
    } catch (err) {
      toast(extractErrorMessage(err, 'Could not join team'), 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-lg mx-auto mt-10">
      <div className="card-surface p-7 space-y-5">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl ai-gradient text-white">
            <Users className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900 dark:text-white">Join a Team</h1>
            <p className="text-xs text-slate-500">Paste your secure invitation token below</p>
          </div>
        </div>

        <form onSubmit={handleJoin} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Invitation Token
            </label>
            <input
              type="text"
              required
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="Paste invitation token..."
              className="input-field font-mono text-xs"
            />
          </div>
          <button type="submit" disabled={loading} className="btn-primary w-full">
            <CheckCircle2 className="h-4 w-4" />
            {loading ? 'Joining...' : 'Accept & Join Team'}
          </button>
        </form>
      </div>
    </div>
  );
}
