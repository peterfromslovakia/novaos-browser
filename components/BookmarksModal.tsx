
import React, { useState, useMemo } from 'react';
import { ICONS } from '../constants';
import { BookmarkItem, Bookmark, BookmarkFolder } from '../types';
import { useT } from '../LanguageContext';

interface BookmarksModalProps {
  isOpen: boolean;
  onClose: () => void;
  bookmarks: BookmarkItem[];
  onNavigate: (url: string) => void;
  onUpdateBookmarks: (newBookmarks: BookmarkItem[]) => void;
  isDarkMode: boolean;
}

const BookmarksModal: React.FC<BookmarksModalProps> = ({ 
  isOpen, 
  onClose, 
  bookmarks, 
  onNavigate, 
  onUpdateBookmarks,
  isDarkMode 
}) => {
  const T = useT();
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');

  const currentFolder = useMemo(() => {
    if (!currentFolderId) return null;
    const findFolder = (items: BookmarkItem[]): BookmarkFolder | null => {
      for (const item of items) {
        if (item.type === 'folder' && item.id === currentFolderId) return item as BookmarkFolder;
        if (item.type === 'folder') {
          const found = findFolder(item.children);
          if (found) return found;
        }
      }
      return null;
    };
    return findFolder(bookmarks);
  }, [bookmarks, currentFolderId]);

  const currentItems = currentFolder ? currentFolder.children : bookmarks;

  const breadcrumbs = useMemo(() => {
    if (!currentFolderId) return [];
    const path: { id: string | null; title: string }[] = [{ id: null, title: T.bookmarks }];
    
    const findPath = (items: BookmarkItem[], targetId: string): boolean => {
      for (const item of items) {
        if (item.type === 'folder') {
          if (item.id === targetId) {
            path.push({ id: item.id, title: item.title });
            return true;
          }
          if (findPath(item.children, targetId)) {
            path.splice(1, 0, { id: item.id, title: item.title });
            return true;
          }
        }
      }
      return false;
    };
    findPath(bookmarks, currentFolderId);
    return path;
  }, [bookmarks, currentFolderId]);

  const handleCreateFolder = () => {
    if (!newFolderName.trim()) return;
    
    const newFolder: BookmarkFolder = {
      type: 'folder',
      id: `folder-${Date.now()}`,
      title: newFolderName,
      children: []
    };

    const addRecursive = (items: BookmarkItem[]): BookmarkItem[] => {
      if (!currentFolderId) return [...items, newFolder];
      return items.map(item => {
        if (item.type === 'folder' && item.id === currentFolderId) {
          return { ...item, children: [...item.children, newFolder] };
        }
        if (item.type === 'folder') {
          return { ...item, children: addRecursive(item.children) };
        }
        return item;
      });
    };

    onUpdateBookmarks(addRecursive(bookmarks));
    setNewFolderName('');
    setIsCreatingFolder(false);
  };

  const handleDelete = (id: string) => {
    const deleteRecursive = (items: BookmarkItem[]): BookmarkItem[] => {
      return items.filter(item => {
        if (item.id === id) return false;
        if (item.type === 'folder') {
          item.children = deleteRecursive(item.children);
        }
        return true;
      });
    };
    onUpdateBookmarks(deleteRecursive(bookmarks));
  };

  if (!isOpen) return null;

  const glassClass = isDarkMode ? 'dark-glass' : 'glass';

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/30 backdrop-blur-md transition-all animate-in fade-in duration-300">
      <div className={`${glassClass} w-full max-w-lg rounded-[2.5rem] shadow-2xl overflow-hidden flex flex-col h-[550px] border border-white/50 animate-in zoom-in-95 duration-300`}>
        <div className="flex items-center justify-between p-6 border-b border-black/5 bg-white/10">
          <div className="flex items-center gap-3">
            <ICONS.Bookmark filled={true} className="text-blue-600" />
            <h2 className="text-xl font-bold">{T.bookmarks}</h2>
          </div>
          <div className="flex items-center gap-2">
            <button 
              onClick={() => setIsCreatingFolder(true)}
              className="p-2 hover:bg-blue-600 hover:text-white rounded-xl transition-all"
              title={T.newFolder}
            >
              <ICONS.Add />
            </button>
            <button onClick={onClose} className="p-2 hover:bg-black/5 rounded-full">
              <ICONS.Close />
            </button>
          </div>
        </div>

        {/* Breadcrumbs */}
        <div className="flex items-center gap-1 px-6 py-2 bg-black/5 overflow-x-auto no-scrollbar border-b border-black/5">
          {breadcrumbs.map((bc, idx) => (
            <React.Fragment key={bc.id || 'root'}>
              <button 
                onClick={() => { setCurrentFolderId(bc.id); setIsCreatingFolder(false); }}
                className={`text-[10px] font-black uppercase tracking-widest whitespace-nowrap transition-colors hover:text-blue-600 ${bc.id === currentFolderId ? 'text-blue-600' : 'text-gray-400'}`}
              >
                {bc.title}
              </button>
              {idx < breadcrumbs.length - 1 && <ICONS.ChevronRight />}
            </React.Fragment>
          ))}
          {breadcrumbs.length === 0 && (
            <span className="text-[10px] font-black uppercase tracking-widest text-blue-600">{T.bookmarks}</span>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2 bg-white/5">
          {isCreatingFolder && (
            <div className={`p-4 rounded-2xl border border-blue-500/30 animate-in slide-in-from-top duration-300 mb-4 ${isDarkMode ? 'bg-blue-900/10' : 'bg-blue-50'}`}>
              <div className="flex items-center gap-2">
                <ICONS.Folder />
                <input 
                  autoFocus
                  placeholder={T.folderName}
                  className={`flex-1 bg-transparent border-b border-blue-500/30 outline-none text-sm font-bold p-1`}
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleCreateFolder()}
                />
              </div>
              <div className="flex justify-end gap-2 mt-3">
                <button onClick={() => setIsCreatingFolder(false)} className="text-[10px] font-black uppercase tracking-widest px-3 py-1">{T.cancel}</button>
                <button onClick={handleCreateFolder} className="text-[10px] font-black uppercase tracking-widest px-3 py-1 bg-blue-600 text-white rounded-lg">Vytvoriť</button>
              </div>
            </div>
          )}

          {currentItems.length === 0 && !isCreatingFolder ? (
            <div className="h-full flex flex-col items-center justify-center opacity-30 gap-4 py-20">
                <ICONS.Bookmark size={48} />
                <p className="font-bold uppercase tracking-widest text-xs">Priečinok je prázdny</p>
            </div>
          ) : (
            currentItems.map(item => (
              <div 
                key={item.id}
                className="group flex items-center justify-between p-4 bg-white/10 hover:bg-white/20 rounded-2xl border border-white/10 transition-all shadow-sm hover:shadow-md cursor-pointer"
                onClick={() => {
                  if (item.type === 'folder') {
                    setCurrentFolderId(item.id);
                  } else {
                    onNavigate(item.url);
                    onClose();
                  }
                }}
              >
                <div className="flex items-center gap-4 flex-1 min-w-0">
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold text-lg flex-shrink-0 ${item.type === 'folder' ? 'bg-amber-100 text-amber-600' : 'bg-blue-50 text-blue-600'}`}>
                    {item.type === 'folder' ? <ICONS.Folder /> : (item.title[0] || '?')}
                  </div>
                  <div className="flex flex-col min-w-0">
                    <span className="font-bold truncate text-sm">{item.title}</span>
                    <span className="text-[10px] opacity-50 truncate">
                      {item.type === 'folder' ? `${item.children.length} položiek` : item.url}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  {item.type === 'folder' && (
                    <div className="p-2 opacity-30 group-hover:opacity-100">
                      <ICONS.ChevronRight />
                    </div>
                  )}
                  <button 
                    onClick={(e) => { e.stopPropagation(); handleDelete(item.id); }}
                    className="p-2 opacity-0 group-hover:opacity-100 hover:bg-red-500/20 text-red-500 rounded-xl transition-all"
                  >
                    <ICONS.Trash />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
        
        <div className="p-4 bg-black/5 border-t border-black/5 text-center">
            <p className="text-[10px] font-black text-gray-400 uppercase tracking-[0.2em]">Inteligentné organizovanie aktívne</p>
        </div>
      </div>
    </div>
  );
};

export default BookmarksModal;
