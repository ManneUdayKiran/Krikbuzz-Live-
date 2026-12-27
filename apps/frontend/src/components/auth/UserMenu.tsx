import { useState, type MouseEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Avatar,
  Box,
  Button,
  Divider,
  ListItemIcon,
  Menu,
  MenuItem,
  Typography,
} from '@mui/material';
import { ChevronDown, LogOut, Radio, Shield, User } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return 'U';
  }
  if (parts.length === 1) {
    return parts[0]!.slice(0, 2).toUpperCase();
  }
  return `${parts[0]![0] ?? ''}${parts[parts.length - 1]![0] ?? ''}`.toUpperCase();
}

export function UserMenu() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, logout, isLoading } = useAuth();
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);

  if (!user) {
    return null;
  }

  const open = Boolean(anchorEl);
  const handleOpen = (event: MouseEvent<HTMLButtonElement>) => {
    setAnchorEl(event.currentTarget);
  };
  const handleClose = () => {
    setAnchorEl(null);
  };

  const handleNavigate = (path: string) => {
    handleClose();
    navigate(path);
  };

  const handleLogout = async () => {
    handleClose();
    await logout();
    navigate('/', { replace: true });
  };

  return (
    <Box sx={{ minWidth: 0 }}>
      <Button
        id="user-menu-button"
        aria-controls={open ? 'user-account-menu' : undefined}
        aria-haspopup="true"
        aria-expanded={open ? 'true' : undefined}
        onClick={handleOpen}
        disabled={isLoading}
        endIcon={<ChevronDown size={15} color="#94A3B8" />}
        sx={{
          position: 'relative',
          color: 'text.primary',
          borderRadius: 99,
          p: 0.4,
          pr: 0.75,
          minWidth: 0,
          '&:hover': {
            backgroundColor: 'rgba(23, 42, 69, 0.75)',
          },
        }}
      >
        <Avatar
          sx={{
            width: 34,
            height: 34,
            fontSize: '0.82rem',
            fontWeight: 800,
            bgcolor: user.role === 'admin' ? 'secondary.main' : 'primary.main',
            color: '#04120A',
          }}
        >
          {getInitials(user.name)}
        </Avatar>
        <Box
          component="span"
          sx={{
            position: 'absolute',
            width: 1,
            height: 1,
            overflow: 'hidden',
            clip: 'rect(0 0 0 0)',
            whiteSpace: 'nowrap',
          }}
        >
          {user.name}
        </Box>
      </Button>

      <Menu
        id="user-account-menu"
        anchorEl={anchorEl}
        open={open}
        onClose={handleClose}
        MenuListProps={{
          'aria-labelledby': 'user-menu-button',
        }}
        transformOrigin={{ horizontal: 'right', vertical: 'top' }}
        anchorOrigin={{ horizontal: 'right', vertical: 'bottom' }}
        slotProps={{
          paper: {
            sx: {
              mt: 1,
              minWidth: 220,
              backgroundColor: '#101E30',
              border: '1px solid rgba(148, 163, 184, 0.2)',
            },
          },
        }}
      >
        <Box sx={{ px: 2, py: 1.25 }}>
          <Typography variant="subtitle2" noWrap>
            {user.name}
          </Typography>
          <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block' }}>
            {user.email}
          </Typography>
        </Box>
        <Divider />
        <MenuItem onClick={() => handleNavigate('/account')}>
          <ListItemIcon>
            <User size={16} />
          </ListItemIcon>
          Account
        </MenuItem>
        {user.role === 'admin' && !location.pathname.startsWith('/admin') && (
          <MenuItem onClick={() => handleNavigate('/admin')}>
            <ListItemIcon>
              <Shield size={16} />
            </ListItemIcon>
            Admin Dashboard
          </MenuItem>
        )}
        {user.role === 'admin' && location.pathname.startsWith('/admin') && (
          <MenuItem onClick={() => handleNavigate('/')}>
            <ListItemIcon>
              <Radio size={16} />
            </ListItemIcon>
            Fan Match Centre
          </MenuItem>
        )}
        <MenuItem onClick={() => void handleLogout()}>
          <ListItemIcon>
            <LogOut size={16} />
          </ListItemIcon>
          Logout
        </MenuItem>
      </Menu>
    </Box>
  );
}
