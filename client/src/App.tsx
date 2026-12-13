import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Dashboard } from './pages/Dashboard';
import { Login } from './pages/Login';
import { authApi, getStoredToken, setStoredToken } from './services/api';
import { User } from './types';

export const App: React.FC = () => {
  const [user, setUser] = useState<User | null>(null);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      setIsCheckingAuth(false);
      return;
    }

    authApi
      .me()
      .then((res) => {
        setUser(res.user);
      })
      .catch(() => {
        setStoredToken(null);
        setUser(null);
      })
      .finally(() => {
        setIsCheckingAuth(false);
      });
  }, []);

  const handleAuthenticated = (token: string, authedUser: User) => {
    setStoredToken(token);
    setUser(authedUser);
  };

  const handleLogout = () => {
    setStoredToken(null);
    setUser(null);
  };

  if (isCheckingAuth) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-950 text-slate-300">
        <div className="flex items-center gap-2 text-sm">
          <Loader2 className="h-5 w-5 animate-spin text-indigo-400" />
          Restoring session...
        </div>
      </div>
    );
  }

  if (!user) {
    return <Login onAuthenticated={handleAuthenticated} />;
  }

  return <Dashboard user={user} onLogout={handleLogout} />;
};

export default App;
