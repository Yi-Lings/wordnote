import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import { BookOpenText, Camera, Check, Compass, Leaf, Pencil, Sparkles, X } from 'lucide-react'
import { useLocalStorage } from './hooks/useLocalStorage'
import { MotionPresence } from './components/MotionPresence'
import type { UserProfile } from './types'

const defaultProfile: UserProfile = {
  name: '学习者',
  avatar: 'preset:leaf',
  avatarColor: '#2f7054',
}

const avatarPresets = [
  { id: 'leaf', label: '自然', color: '#2f7054', background: '#e4f1e8', icon: Leaf },
  { id: 'book', label: '阅读', color: '#a45d39', background: '#f8e8dc', icon: BookOpenText },
  { id: 'compass', label: '探索', color: '#356b87', background: '#e3eff4', icon: Compass },
  { id: 'sparkle', label: '专注', color: '#8a6b29', background: '#f7efd7', icon: Sparkles },
] as const

function presetFor(value: string) {
  return avatarPresets.find((preset) => value === `preset:${preset.id}`) ?? avatarPresets[0]
}

function profileInitial(name: string) {
  return name.trim().slice(0, 1).toUpperCase() || '学'
}

export function AvatarVisual({ profile, className = '' }: { profile: UserProfile, className?: string }) {
  const preset = presetFor(profile.avatar)
  const Icon = preset.icon
  const isImage = profile.avatar.startsWith('data:image/')

  return (
    <span
      className={`profile-avatar ${isImage ? 'has-image' : ''} ${className}`.trim()}
      style={{ backgroundColor: isImage ? '#e6eee9' : preset.background, color: isImage ? undefined : profile.avatarColor || preset.color }}
    >
      {isImage ? <img src={profile.avatar} alt="" /> : <Icon size={25} strokeWidth={1.8} aria-hidden="true" />}
      {!isImage && <span className="profile-avatar-initial">{profileInitial(profile.name)}</span>}
    </span>
  )
}

function compressAvatar(file: File) {
  return new Promise<string>((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file)
    const image = new window.Image()
    image.onload = () => {
      try {
        const edge = 256
        const scale = Math.max(edge / image.width, edge / image.height)
        const width = Math.max(1, Math.round(image.width * scale))
        const height = Math.max(1, Math.round(image.height * scale))
        const canvas = document.createElement('canvas')
        canvas.width = edge
        canvas.height = edge
        const context = canvas.getContext('2d')
        if (!context) throw new Error('Canvas is unavailable')
        context.fillStyle = '#e6eee9'
        context.fillRect(0, 0, edge, edge)
        context.drawImage(image, Math.round((edge - width) / 2), Math.round((edge - height) / 2), width, height)
        resolve(canvas.toDataURL('image/jpeg', 0.82))
      } catch (error) {
        reject(error)
      } finally {
        URL.revokeObjectURL(objectUrl)
      }
    }
    image.onerror = () => {
      URL.revokeObjectURL(objectUrl)
      reject(new Error('Unable to decode image'))
    }
    image.src = objectUrl
  })
}

export function ProfileIdentity({ streakDays, registerBackHandler }: {
  streakDays: number
  registerBackHandler: (handler: (() => boolean) | null) => void
}) {
  const [profile, setProfile] = useLocalStorage<UserProfile>('shici-user-profile', defaultProfile)
  const [editorOpen, setEditorOpen] = useState(false)
  const scrollPositionRef = useRef(0)
  const safeProfile: UserProfile = {
    ...defaultProfile,
    ...(profile && typeof profile === 'object' ? profile : {}),
    name: profile?.name?.trim() || defaultProfile.name,
    avatar: profile?.avatar || defaultProfile.avatar,
    avatarColor: profile?.avatarColor || defaultProfile.avatarColor,
  }
  const openEditor = () => {
    scrollPositionRef.current = window.scrollY
    setEditorOpen(true)
  }
  const closeEditor = () => {
    setEditorOpen(false)
    window.requestAnimationFrame(() => window.scrollTo({ top: scrollPositionRef.current, left: 0, behavior: 'auto' }))
  }

  useEffect(() => {
    const handleBack = () => {
      if (!editorOpen) return false
      closeEditor()
      return true
    }
    registerBackHandler(handleBack)
    return () => registerBackHandler(null)
  }, [editorOpen, registerBackHandler])

  return (
    <>
      <header className="profile-header">
        <button type="button" className="profile-avatar-button" onClick={openEditor} aria-label="编辑个人资料" title="编辑个人资料">
          <AvatarVisual profile={safeProfile} />
          <span className="profile-avatar-edit"><Pencil size={13} /></span>
        </button>
        <div className="profile-identity-copy"><p>个人资料</p><h1>{safeProfile.name}</h1><span>{streakDays ? `连续学习 ${streakDays} 天` : '今天开始第一次学习'}</span></div>
        <button type="button" className="icon-button" onClick={openEditor} aria-label="编辑个人资料" title="编辑个人资料"><Pencil size={19} /></button>
      </header>
      <MotionPresence exitMs={240}>
        {editorOpen ? <ProfileEditorSheet profile={safeProfile} onSave={(next) => { setProfile(next); closeEditor() }} onClose={closeEditor} /> : null}
      </MotionPresence>
    </>
  )
}

function ProfileEditorSheet({ profile, onSave, onClose }: {
  profile: UserProfile
  onSave: (profile: UserProfile) => void
  onClose: () => void
}) {
  const [name, setName] = useState(profile.name)
  const [avatar, setAvatar] = useState(profile.avatar)
  const [avatarColor, setAvatarColor] = useState(profile.avatarColor)
  const [error, setError] = useState('')
  const fileInputRef = useRef<HTMLInputElement>(null)

  const selectedProfile: UserProfile = { name: name || '学习者', avatar, avatarColor }

  const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setError('请选择图片文件')
      return
    }
    try {
      setAvatar(await compressAvatar(file))
      setError('')
    } catch {
      setError('图片读取失败，请换一张图片')
    }
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const normalizedName = name.trim().slice(0, 18)
    if (!normalizedName) {
      setError('昵称不能为空')
      return
    }
    onSave({ name: normalizedName, avatar: avatar || defaultProfile.avatar, avatarColor })
  }

  return (
    <div className="settings-layer profile-editor-layer" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="settings-sheet profile-editor-sheet" role="dialog" aria-modal="true" aria-label="编辑个人资料">
        <header>
          <div><p className="eyebrow">PROFILE</p><h2>编辑个人资料</h2><p>资料只保存在这台设备上。</p></div>
          <button type="button" className="close-button" onClick={onClose} aria-label="关闭个人资料编辑" title="关闭"><X size={20} /></button>
        </header>
        <form onSubmit={submit}>
          <div className="profile-editor-preview"><AvatarVisual profile={selectedProfile} className="large" /><div><strong>{selectedProfile.name}</strong><span>选择一个头像或上传自己的图片</span></div></div>
          <div className="profile-avatar-actions">
            <label className="profile-upload-button">
              <Camera size={16} />上传图片
              <input ref={fileInputRef} type="file" accept="image/*" onChange={(event) => void handleFile(event)} />
            </label>
            {avatar.startsWith('data:image/') && <button type="button" className="profile-reset-button" onClick={() => { setAvatar(defaultProfile.avatar); setAvatarColor(defaultProfile.avatarColor) }}>恢复预设</button>}
          </div>
          <div className="profile-preset-grid" role="radiogroup" aria-label="选择预设头像">
            {avatarPresets.map((preset) => {
              const selected = avatar === `preset:${preset.id}`
              const Icon = preset.icon
              return <button type="button" key={preset.id} className={`profile-preset ${selected ? 'selected' : ''}`} onClick={() => { setAvatar(`preset:${preset.id}`); setAvatarColor(preset.color) }} role="radio" aria-checked={selected} aria-label={preset.label} title={preset.label}><Icon size={20} /><span>{preset.label}</span>{selected && <Check size={13} />}</button>
            })}
          </div>
          <label className="profile-name-field"><span>昵称</span><input value={name} onChange={(event) => { setName(event.target.value); setError('') }} maxLength={18} placeholder="输入你的昵称" /></label>
          {error && <p className="form-error">{error}</p>}
          <button type="submit" className="settings-save"><Check size={17} />保存资料</button>
        </form>
      </section>
    </div>
  )
}
