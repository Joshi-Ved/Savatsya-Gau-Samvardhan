import { motion, MotionProps, useReducedMotion } from 'framer-motion';
import { cn } from '@/lib/utils';
import { useTheme } from '@/contexts/ThemeContext';

interface AnimatedButtonProps extends MotionProps {
  children: React.ReactNode;
  className?: string;
  variant?: 'primary' | 'secondary' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
  onClick?: () => void;
  delay?: number;
  asChild?: boolean;
  type?: 'button' | 'submit' | 'reset';
  disabled?: boolean;
}

const AnimatedButton: React.FC<AnimatedButtonProps> = ({
  children,
  className = '',
  variant = 'primary',
  size = 'md',
  onClick,
  delay = 0,
  asChild = false,
  type = 'button',
  disabled = false,
  ...motionProps
}) => {
  const { config } = useTheme();
  const reduce = useReducedMotion();
  const shouldAnimate = config.animations && !reduce;

  const baseClasses = 'inline-flex items-center justify-center rounded-md font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50';

  const variantClasses = {
    primary: 'bg-sawatsya-earth hover:bg-sawatsya-wood text-white',
    secondary: 'bg-sawatsya-sand hover:bg-sawatsya-amber text-sawatsya-wood',
    ghost: 'hover:bg-sawatsya-cream text-sawatsya-wood',
  };

  const sizeClasses = {
    sm: 'h-8 px-3 text-sm',
    md: 'h-10 px-4 py-2',
    lg: 'h-12 px-6 text-lg',
  };

  const combinedClasses = cn(
    baseClasses,
    variantClasses[variant],
    sizeClasses[size],
    disabled && 'opacity-50 cursor-not-allowed',
    className
  );

  if (!shouldAnimate) {
    return (
      <button
        type={type}
        disabled={disabled}
        className={combinedClasses}
        onClick={onClick}
      >
        {children}
      </button>
    );
  }

  return (
    <motion.button
      type={type}
      disabled={disabled}
      className={combinedClasses}
      onClick={onClick}
      whileTap={{ scale: 0.97 }}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: 'easeOut', delay }}
      {...motionProps}
    >
      {children}
    </motion.button>
  );
};

interface AnimatedCardProps extends MotionProps {
  children: React.ReactNode;
  className?: string;
  delay?: number;
}

const AnimatedCard: React.FC<AnimatedCardProps> = ({
  children,
  className = '',
  delay = 0,
  ...motionProps
}) => {
  const { config } = useTheme();
  const reduce = useReducedMotion();
  const shouldAnimate = config.animations && !reduce;

  const combinedClasses = cn(
    'rounded-lg border bg-card text-card-foreground shadow-sm overflow-hidden',
    className
  );

  if (!shouldAnimate) {
    return (
      <div className={combinedClasses}>
        {children}
      </div>
    );
  }

  return (
    <motion.div
      className={combinedClasses}
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: 'easeOut', delay }}
      whileHover={{ y: -2 }}
      {...motionProps}
    >
      {children}
    </motion.div>
  );
};

interface AnimatedTextProps extends MotionProps {
  children: React.ReactNode;
  className?: string;
  variant?: 'h1' | 'h2' | 'h3' | 'p';
  delay?: number;
}

const AnimatedText: React.FC<AnimatedTextProps> = ({
  children,
  className = '',
  variant = 'p',
  delay = 0,
  ...motionProps
}) => {
  const { config } = useTheme();
  const reduce = useReducedMotion();
  const shouldAnimate = config.animations && !reduce;
  const Component = variant;

  if (!shouldAnimate) {
    return (
      <Component className={className}>
        {children}
      </Component>
    );
  }

  const MotionComponent = motion[variant] as typeof motion.div;
  return (
    <MotionComponent
      className={className}
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: 'easeOut', delay }}
      {...motionProps}
    >
      {children}
    </MotionComponent>
  );
};

interface FloatingElementProps {
  children: React.ReactNode;
  className?: string;
  duration?: number;
  yOffset?: number;
}

/** Kept for compatibility. It used to bob children up and down forever, which made product cards jitter
 *  under the cursor and cost battery; it now simply renders its children. */
const FloatingElement: React.FC<FloatingElementProps> = ({ children, className = '' }) => (
  <div className={className}>{children}</div>
);

export { AnimatedButton, AnimatedCard, AnimatedText, FloatingElement };
