export type ActiveTab = 'overview' | 'transit' | 'stays' | 'places' | 'itinerary';

interface HeaderProps {
  hasTrip: boolean;
  activeTab: ActiveTab;
  onNavigate: (tab: ActiveTab) => void;
  onNewTrip: () => void;
}

const NAV_ITEMS: Array<{ id: ActiveTab; label: string }> = [
  { id: 'overview', label: 'Plan' },
  { id: 'transit', label: 'Transit' },
  { id: 'stays', label: 'Stays' },
  { id: 'places', label: 'Places' },
];

export function Header({ hasTrip, activeTab, onNavigate, onNewTrip }: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur-sm border-b border-neutral-200">
      <div className="max-w-[1440px] mx-auto h-full px-6 flex items-center justify-between gap-8">
        <button
          type="button"
          onClick={onNewTrip}
          className="text-lg font-bold tracking-tight text-neutral-900 whitespace-nowrap shrink-0 cursor-pointer hover:opacity-80 transition-opacity"
        >
          Waygo
        </button>

        <nav
          aria-label="Primary"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-neutral-500"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = hasTrip && activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                disabled={!hasTrip && item.id !== 'overview'}
                onClick={() => onNavigate(item.id)}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer disabled:cursor-default disabled:opacity-45 ${
                  isActive
                    ? 'text-neutral-900 border-neutral-900'
                    : 'border-transparent hover:text-neutral-900'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <button
          type="button"
          onClick={onNewTrip}
          className="px-4 py-2 text-sm font-medium text-white bg-neutral-900 rounded-lg hover:bg-neutral-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          New trip
        </button>
      </div>
    </header>
  );
}
