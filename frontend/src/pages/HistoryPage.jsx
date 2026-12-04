import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useNavigate } from 'react-router-dom';
import { 
  Search, 
  Loader2, 
  Trash2, 
  ChevronLeft, 
  ChevronRight,
  MessageSquare,
  AlertCircle
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Select';
import { Card, CardHeader, CardContent } from '@/components/ui/Card';
import { chatApi } from '@/utils/api';
import { notifyHistoryChanged, subscribeToHistoryChanges } from '@/utils/historyEvents';
import { formatDistanceToNow } from 'date-fns';

function dedupeConversations(items) {
  const seen = new Set();
  return items.filter((conversation) => {
    if (!conversation?.id || seen.has(conversation.id)) return false;
    seen.add(conversation.id);
    return true;
  });
}

export function HistoryPage() {
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const [conversations, setConversations] = useState([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('');
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, pages: 0 });
  const [deletingId, setDeletingId] = useState(null);
  const [subjects, setSubjects] = useState([]);
  const [error, setError] = useState(null);

  const fetchConversations = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await chatApi.history({ page: pagination.page, limit: pagination.limit, subject: subjectFilter });
      const data = res.data || {};
      if (!Array.isArray(data.conversations)) {
        throw new Error('Unexpected history response');
      }
      setConversations(dedupeConversations(data.conversations));
      const nextPagination = data.pagination || {};
      // Keep the requested limit: letting a response override it would change
      // fetchConversations' dependencies and could retrigger the request.
      setPagination(prev => ({
        ...prev,
        page: Number.isFinite(nextPagination.page) ? nextPagination.page : prev.page,
        total: Number.isFinite(nextPagination.total) ? nextPagination.total : data.conversations.length,
        pages: Number.isFinite(nextPagination.pages) ? nextPagination.pages : prev.pages,
      }));
    } catch (err) {
      console.error('Failed to fetch history:', err);
      setError('Failed to load conversation history');
    } finally {
      setLoading(false);
    }
  }, [pagination.page, pagination.limit, subjectFilter]);

  const fetchSubjects = useCallback(async () => {
    try {
      // The history endpoint caps `limit` at 50; asking for more returns a 400
      // and silently leaves the subject filter empty.
      const res = await chatApi.history({ limit: 50 });
      const conversations = Array.isArray(res.data?.conversations) ? res.data.conversations : [];
      const uniqueSubjects = [...new Set(conversations.map(c => c.subject).filter(Boolean))];
      setSubjects(uniqueSubjects);
    } catch (err) {
      console.error('Failed to fetch subjects:', err);
    }
  }, []);

  useEffect(() => {
    if (!isAuthenticated) {
      navigate('/login');
      return;
    }
    fetchConversations();
    fetchSubjects();
  }, [isAuthenticated, navigate, fetchConversations, fetchSubjects]);

  // Stay in sync when a conversation is created or deleted from another route
  // or tab without requiring a manual refresh.
  useEffect(() => {
    if (!isAuthenticated) return undefined;
    const refresh = () => {
      fetchConversations();
      fetchSubjects();
    };
    const unsubscribe = subscribeToHistoryChanges(refresh);
    window.addEventListener('pu:history-updated', refresh);
    return () => {
      unsubscribe();
      window.removeEventListener('pu:history-updated', refresh);
    };
  }, [isAuthenticated, fetchConversations, fetchSubjects]);

  const handleDelete = async (id) => {
    if (!confirm('Delete this conversation?')) return;
    setDeletingId(id);
    const previous = conversations;
    // Remove immediately so the row disappears without waiting for the API.
    setConversations((items) => items.filter((item) => item.id !== id));
    try {
      await chatApi.deleteConversation(id);
      // The history-change subscription refreshes this page (and the sidebar).
      notifyHistoryChanged({ conversationId: id, deleted: true });
    } catch (err) {
      console.error('Failed to delete conversation:', err);
      setConversations(previous);
      setError('Failed to delete conversation');
    } finally {
      setDeletingId(null);
    }
  };

  const handleOpen = (id) => {
    navigate(`/ask?conversation=${id}`);
  };

  const filteredConversations = conversations.filter(c => 
    c.title?.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display font-medium text-2xl text-chalk">History</h1>
        <p className="text-chalk/60">Your past conversations</p>
      </div>

      <Card padding="p-0">
        <CardHeader className="p-4 border-b border-rule-line">
          <div className="flex flex-col sm:flex-row gap-4">
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-chalk/40" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search conversations..."
                className="w-full pl-10 pr-4 py-2 rounded-lg bg-rule-line/30 border border-rule-line text-chalk placeholder:text-chalk/40 focus:outline-none focus:border-amber-chalk"
              />
            </div>
            <Select
              value={subjectFilter}
              onChange={(e) => { setSubjectFilter(e.target.value); setPagination(prev => ({ ...prev, page: 1 })); }}
              placeholder="All subjects"
              options={[{ value: '', label: 'All subjects' }, ...subjects.map(s => ({ value: s, label: s }))]}
              className="w-48"
            />
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {error && (
            <div className="p-8 text-center text-rust">
              <AlertCircle className="w-8 h-8 mx-auto mb-2" />
              <p className="mb-4">{error}</p>
              <Button variant="secondary" onClick={fetchConversations}>
                Retry
              </Button>
            </div>
          )}
          {loading ? (
            <div className="p-8 text-center">
              <Loader2 className="w-8 h-8 animate-spin text-amber-chalk mx-auto mb-2" />
              <p className="text-chalk/60">Loading history...</p>
            </div>
          ) : error ? null : filteredConversations.length === 0 ? (
            <div className="p-12 text-center">
              <MessageSquare className="w-16 h-16 text-chalk/30 mx-auto mb-4" />
              <h3 className="font-display font-medium text-lg text-chalk mb-2">No conversations yet</h3>
              <p className="text-chalk/60 mb-6">Start asking questions to build your history</p>
              <Button onClick={() => navigate('/ask')}>
                Ask a question
              </Button>
            </div>
          ) : (
            <div className="divide-y divide-rule-line">
              {filteredConversations.map(conv => (
                <div key={conv.id} className="p-4 hover:bg-rule-line/20 transition-colors">
                  <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <h4 className="font-medium text-chalk truncate">{conv.title || 'Untitled conversation'}</h4>
                        <span className="text-xs text-chalk/50 whitespace-nowrap">
                          {formatDistanceToNow(new Date(conv.lastMessageAt), { addSuffix: true })}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 mt-1 text-sm text-chalk/60">
                        <span className="px-2 py-0.5 bg-amber-chalk/10 text-amber-chalk rounded text-xs font-mono">
                          {conv.subject}
                        </span>
                        <span>{conv.messageCount} messages</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button variant="ghost" size="sm" onClick={() => handleOpen(conv.id)}>
                        <MessageSquare className="w-4 h-4" />
                        <span className="hidden sm:inline">Open</span>
                      </Button>
                      <Button 
                        variant="ghost" 
                        size="sm" 
                        onClick={() => handleDelete(conv.id)} 
                        disabled={deletingId === conv.id}
                        className="text-rust hover:bg-rust/10"
                      >
                        {deletingId === conv.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {pagination.pages > 1 && (
            <div className="p-4 border-t border-rule-line flex items-center justify-between">
              <p className="text-sm text-chalk/60">
                Page {pagination.page} of {pagination.pages} ({pagination.total} total)
              </p>
              <div className="flex gap-2">
                <Button 
                  variant="ghost" 
                  size="sm" 
                  onClick={() => setPagination(prev => ({ ...prev, page: prev.page - 1 }))} 
                  disabled={pagination.page === 1 || loading}
                >
                  <ChevronLeft className="w-4 h-4" />
                </Button>
                <Button 
                  variant="ghost" 
                  size="sm" 
                  onClick={() => setPagination(prev => ({ ...prev, page: prev.page + 1 }))} 
                  disabled={pagination.page === pagination.pages || loading}
                >
                  <ChevronRight className="w-4 h-4" />
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}



