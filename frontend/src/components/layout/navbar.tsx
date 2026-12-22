import React, { useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { Menu, User, ShoppingCart, MapPin, LogOut } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import { useCart } from '@/contexts/CartContext';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
  DropdownMenuLabel
} from '@/components/ui/dropdown-menu';

import { GOOGLE_MAPS_LOCATION_URL } from '@/config/constants';

const Navbar = () => {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const { user, isAuthenticated, logout } = useAuth();
  const { totalItems } = useCart();

  const toggleMenu = () => {
    setIsMenuOpen(!isMenuOpen);
  };

  const handleLogout = () => {
    logout();
    setIsMenuOpen(false);
  };

  const handleLocateUs = () => {
    window.open(GOOGLE_MAPS_LOCATION_URL, '_blank', 'noopener,noreferrer');
  };

  return (
    <nav className="sticky top-0 z-50 border-b border-border/70 bg-background/85 backdrop-blur-md supports-[backdrop-filter]:bg-background/70 dark:bg-dark-navbar/90">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between h-16">
          <div className="flex items-center">
            <Link to="/" className="flex-shrink-0 flex items-center">
              <span className="whitespace-nowrap font-serif text-lg font-bold tracking-wide text-primary sm:text-xl md:text-2xl">SAVATSYA GAU SAMVARDHAN</span>
            </Link>
            <div className="hidden md:ml-10 md:flex md:space-x-1 whitespace-nowrap">
              {[['/', 'Home'], ['/products', 'Products'], ['/about', 'About'], ['/contact', 'Contact']].map(([to, label]) => (
                <NavLink
                  key={to}
                  to={to}
                  end={to === '/'}
                  className={({ isActive }) => `rounded-lg px-3 py-2 text-sm font-medium transition-colors ${isActive ? 'bg-primary/10 text-primary' : 'text-foreground/80 hover:bg-muted hover:text-foreground'}`}
                >
                  {label}
                </NavLink>
              ))}
              <button
                onClick={handleLocateUs}
                className="flex items-center gap-1 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium text-foreground/80 transition-colors hover:bg-muted hover:text-foreground"
              >
                <MapPin size={16} />
                Locate Us
              </button>
            </div>
          </div>

          <div className="hidden md:flex items-center space-x-4 whitespace-nowrap">
            {isAuthenticated ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" className="h-auto gap-2 rounded-full p-1.5 pr-3" aria-label="Account menu">
                    <span className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-full bg-primary text-sm font-semibold text-primary-foreground">
                      {(() => {
                        const avatarSrc = user?.avatar || user?.profilePicture || null;
                        return avatarSrc
                          ? <img src={avatarSrc} alt="" className="h-full w-full object-cover" />
                          : <span>{user?.name?.charAt(0).toUpperCase() || 'U'}</span>;
                      })()}
                    </span>
                    <span className="hidden font-medium lg:block">{user?.name}</span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuLabel>My Account</DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem asChild>
                    <Link to="/profile">
                      <User className="mr-2 h-4 w-4" />
                      <span>Profile</span>
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={handleLogout} className="focus:bg-red-50 dark:focus:bg-red-900/20 focus:text-red-600 dark:focus:text-red-400 cursor-pointer">
                    <LogOut className="mr-2 h-4 w-4" />
                    <span>Log out</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <Button asChild variant="outline" size="sm"><Link to="/login"><User /> Sign in</Link></Button>
            )}

            <Link to="/cart" className="relative rounded-lg p-2 text-foreground/80 transition-colors hover:bg-muted hover:text-foreground" aria-label={`Cart, ${totalItems} items`}>
              <ShoppingCart size={20} />
              {totalItems > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1 text-[11px] font-semibold text-accent-foreground">
                  {totalItems}
                </span>
              )}
            </Link>
          </div>

          <div className="flex items-center md:hidden">
            <Link to="/cart" className="relative mr-2 p-2 text-foreground" aria-label={`Cart, ${totalItems} items`}>
              <ShoppingCart size={20} />
              {totalItems > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[10px] font-semibold text-accent-foreground">
                  {totalItems}
                </span>
              )}
            </Link>
            <Button
              variant="ghost"
              size="sm"
              onClick={toggleMenu}
              aria-label="Toggle menu"
            >
              <Menu size={24} />
            </Button>
          </div>
        </div>
      </div>

      { }
      {isMenuOpen && (
        <div className="border-t border-border bg-background md:hidden">
          <div className="px-2 pt-2 pb-3 space-y-1 sm:px-3">
            <Link to="/"
              className="block px-3 py-2 text-foreground hover:bg-muted rounded-lg"
              onClick={() => setIsMenuOpen(false)}
            >
              Home
            </Link>
            <Link to="/products"
              className="block px-3 py-2 text-foreground hover:bg-muted rounded-lg"
              onClick={() => setIsMenuOpen(false)}
            >
              Products
            </Link>
            <Link to="/about"
              className="block px-3 py-2 text-foreground hover:bg-muted rounded-lg"
              onClick={() => setIsMenuOpen(false)}
            >
              About
            </Link>
            <Link to="/contact"
              className="block px-3 py-2 text-foreground hover:bg-muted rounded-lg"
              onClick={() => setIsMenuOpen(false)}
            >
              Contact
            </Link>
            <button
              onClick={() => {
                handleLocateUs();
                setIsMenuOpen(false);
              }}
              className="block w-full text-left px-3 py-2 text-foreground hover:bg-muted rounded-lg"
            >
              <MapPin size={16} className="inline mr-2" />
              Locate Us
            </button>

            {isAuthenticated ? (
              <>
                <div className="px-3 py-2 border-t border-sawatsya-sand hover:bg-sawatsya-cream transition-colors duration-200 rounded-md mx-2">
                  <div className="flex items-center space-x-3">
                    <div className="w-8 h-8 rounded-full overflow-hidden bg-sawatsya-earth text-white flex items-center justify-center text-sm font-medium hover:bg-sawatsya-terracotta hover:scale-105 transition-all duration-200 shadow-sm">
                      {(() => {
                        const avatarSrc = user?.avatar || user?.profilePicture || null;
                        if (avatarSrc) {
                          return <img src={avatarSrc} alt={user?.name || 'User'} className="w-full h-full object-cover hover:brightness-110 transition-all duration-200" />;
                        }
                        return <span className="text-white font-semibold">{user?.name?.charAt(0).toUpperCase() || 'U'}</span>;
                      })()}
                    </div>
                    <div>
                      <p className="text-sm font-medium text-sawatsya-wood">{user?.name}</p>
                      <p className="text-xs text-gray-500">{user?.email}</p>
                    </div>
                  </div>
                </div>
                <Link to="/profile"
                  className="block px-3 py-2 text-foreground hover:bg-muted rounded-lg"
                  onClick={() => setIsMenuOpen(false)}
                >
                  <User size={16} className="inline mr-2" />
                  Profile
                </Link>
                <button
                  onClick={handleLogout}
                  className="block w-full text-left px-3 py-2 text-foreground hover:bg-muted rounded-lg"
                >
                  <LogOut size={16} className="inline mr-2" />
                  Logout
                </button>
              </>
            ) : (
              <Link to="/login"
                className="block px-3 py-2 text-foreground hover:bg-muted rounded-lg"
                onClick={() => setIsMenuOpen(false)}
              >
                <User size={16} className="inline mr-2" />
                Login / Register
              </Link>
            )}
          </div>
        </div>
      )}
    </nav>
  );
};

export default Navbar;
