import { useId, useState } from 'react'
import { Camera, LoaderCircle } from 'lucide-react'
import Avatar from './Avatar'

async function compressAvatar(file: File): Promise<string> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('请选择 JPG、PNG 或 WebP 图片')
  if (file.size > 8 * 1024 * 1024) throw new Error('头像原图不能超过 8 MB')
  const source = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('图片读取失败，请重新选择'))
    reader.readAsDataURL(file)
  })
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const element = new Image()
    element.onload = () => resolve(element)
    element.onerror = () => reject(new Error('图片无法识别，请换一张图片'))
    element.src = source
  })
  const scale = Math.min(1, 512 / Math.max(image.naturalWidth, image.naturalHeight))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
  const context = canvas.getContext('2d')
  if (!context) throw new Error('当前环境无法处理图片')
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.84)
}

export default function AvatarPicker({ name, value, onChange }: { name: string; value: string; onChange: (value: string) => void }) {
  const inputId = useId()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function select(file?: File) {
    if (!file) return
    setBusy(true); setError('')
    try { onChange(await compressAvatar(file)) }
    catch (error) { setError(error instanceof Error ? error.message : '头像处理失败') }
    finally { setBusy(false) }
  }
  return <div className="avatar-picker"><Avatar name={name || '新'} avatarUrl={value} large /><div><label htmlFor={inputId}>{busy ? <LoaderCircle className="spin" size={15} /> : <Camera size={15} />}{value ? '更换头像' : '上传头像'}<span>选填</span></label><input id={inputId} type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={event => select(event.target.files?.[0])} /><p>不传则使用昵称第一个字，图片会自动压缩。</p>{error && <small role="alert">{error}</small>}</div></div>
}
