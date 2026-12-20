import React, { createContext, useContext, useState, useEffect } from 'react';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [workspaces, setWorkspaces] = useState([]);
  const [accessToken, setAccessToken] = useState(() => localStorage.getItem('quiz_access_token'));
  const [refreshToken, setRefreshToken] = useState(() => localStorage.getItem('quiz_refresh_token'));
  const [loading, setLoading] = useState(true);

  const loadWorkspaces = async (token) => {
    if (!token) {
      setWorkspaces([]);
      return;
    }
    try {
      const res = await fetch('/api/v1/auth/workspaces', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success && Array.isArray(data.data?.workspaces)) {
        setWorkspaces(data.data.workspaces);
      }
    } catch {}
  };

  // Load user profile on initial mount if token present
  useEffect(() => {
    async function initUser() {
      if (accessToken) {
        try {
          const res = await fetch('/api/v1/users/profile', {
            headers: { 'Authorization': `Bearer ${accessToken}` }
          });
          const data = await res.json();
          if (data.success) {
            setUser(data.data.profile);
            loadWorkspaces(accessToken);
          } else {
            // Attempt token refresh
            await refreshSession();
          }
        } catch (err) {
          console.error('[AuthContext] Init error:', err);
          logout();
        }
      } else {
        setWorkspaces([]);
      }
      setLoading(false);
    }
    initUser();
  }, [accessToken]);

  const refreshSession = async () => {
    const currentRefresh = refreshToken || localStorage.getItem('quiz_refresh_token');
    if (!currentRefresh) {
      logout();
      return null;
    }
    try {
      const res = await fetch('/api/v1/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: currentRefresh })
      });
      const data = await res.json();
      if (data.success && data.data?.accessToken) {
        setSession(data.data.accessToken, data.data.refreshToken);
        return data.data.accessToken;
      }
      logout();
      return null;
    } catch {
      logout();
      return null;
    }
  };

  const setSession = (newAccessToken, newRefreshToken, userData = null) => {
    setAccessToken(newAccessToken);
    setRefreshToken(newRefreshToken);
    localStorage.setItem('quiz_access_token', newAccessToken);
    localStorage.setItem('quiz_refresh_token', newRefreshToken);
    if (userData) {
      setUser(userData);
    }
  };

  const logout = async () => {
    if (accessToken) {
      try {
        await fetch('/api/v1/auth/logout', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${accessToken}`
          },
          body: JSON.stringify({ refreshToken })
        });
      } catch (e) {}
    }
    setAccessToken(null);
    setRefreshToken(null);
    setUser(null);
    setWorkspaces([]);
    localStorage.removeItem('quiz_access_token');
    localStorage.removeItem('quiz_refresh_token');
  };

  const switchWorkspace = async (workspaceUserId) => {
    if (!accessToken || !workspaceUserId) return { success: false };
    try {
      const res = await fetch('/api/v1/auth/switch-workspace', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ workspaceUserId })
      });
      const data = await res.json();
      if (data.success && data.data?.accessToken) {
        setSession(data.data.accessToken, data.data.refreshToken, data.data.user);
        return { success: true, user: data.data.user };
      }
      return { success: false, message: data.error?.message };
    } catch {
      return { success: false, message: 'Network error switching workspace' };
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        workspaces,
        switchWorkspace,
        accessToken,
        refreshToken,
        loading,
        setSession,
        refreshSession,
        logout,
        setUser
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
