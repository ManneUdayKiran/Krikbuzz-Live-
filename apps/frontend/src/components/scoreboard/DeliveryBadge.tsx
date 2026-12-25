import { Box, Tooltip } from '@mui/material';
import {
  classifyDeliveryVisual,
  type CompactDeliveryInput,
} from '../../utils/deliveryPresentation';

interface DeliveryBadgeProps {
  delivery: CompactDeliveryInput;
  isLatest?: boolean;
  size?: 'sm' | 'md';
  shape?: 'circle' | 'square';
}

export function DeliveryBadge({
  delivery,
  isLatest = false,
  size = 'md',
  shape = 'circle',
}: DeliveryBadgeProps) {
  const spec = classifyDeliveryVisual(delivery);
  const minDim = size === 'sm' ? 28 : 32;
  const resolvedRadius = spec.label.length > 2 ? '6px' : shape === 'square' ? '5px' : '50%';

  return (
    <Tooltip title={spec.tooltip} arrow enterTouchDelay={0}>
      <Box
        component="span"
        aria-label={spec.tooltip}
        sx={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          minWidth: minDim,
          height: minDim,
          px: spec.label.length > 2 ? 1 : 0.5,
          borderRadius: resolvedRadius,
          backgroundColor: spec.bgColor,
          color: spec.textColor,
          border: `1.5px solid ${spec.borderColor}`,
          fontSize: size === 'sm' ? '0.74rem' : '0.8rem',
          fontWeight: 800,
          fontVariantNumeric: 'tabular-nums',
          lineHeight: 1,
          whiteSpace: 'nowrap',
          flexShrink: 0,
          boxShadow: isLatest ? `0 0 0 2px ${spec.borderColor}44` : 'none',
          transition: 'transform 160ms ease',
        }}
      >
        {spec.label}
      </Box>
    </Tooltip>
  );
}
