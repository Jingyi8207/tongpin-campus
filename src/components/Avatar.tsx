type AvatarProps = { name: string; avatarUrl?: string | null; large?: boolean; onClick?: () => void; label?: string }

export default function Avatar({ name, avatarUrl, large = false, onClick, label }: AvatarProps) {
  const content = avatarUrl ? <img src={avatarUrl} alt={`${name}的头像`} /> : name.slice(0, 1)
  const className = `profile-initial ${large ? 'profile-initial-large' : ''}`
  if (onClick) return <button type="button" className={`${className} avatar-link`} onClick={onClick} aria-label={label || `查看${name}的个人主页`}>{content}</button>
  return <span className={className}>{content}</span>
}
