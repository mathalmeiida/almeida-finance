import React, { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Mail, Lock, Eye, EyeOff, User, AlertCircle, CheckCircle2, ShieldCheck } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext'
import LogoMarca from '../../components/LogoMarca'

export default function Cadastro() {
  const { cadastrar } = useAuth()
  const navigate = useNavigate()

  const [form, setForm] = useState({ nome: '', email: '', senha: '', confirmarSenha: '' })
  const [mostrarSenha, setMostrarSenha] = useState(false)
  const [erro, setErro] = useState('')
  const [sucesso, setSucesso] = useState(false)
  const [carregando, setCarregando] = useState(false)

  function handleChange(e) {
    setForm(prev => ({ ...prev, [e.target.name]: e.target.value }))
    setErro('')
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setErro('')

    if (form.senha.length < 6) {
      setErro('A senha deve ter pelo menos 6 caracteres.')
      return
    }
    if (form.senha !== form.confirmarSenha) {
      setErro('As senhas não coincidem.')
      return
    }

    setCarregando(true)
    try {
      await cadastrar({ nome: form.nome, email: form.email, senha: form.senha })
      setSucesso(true)
    } catch (err) {
      setErro(traduzirErro(err.message))
    } finally {
      setCarregando(false)
    }
  }

  // Tela de sucesso (quando o Supabase exige confirmação por e-mail)
  if (sucesso) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-gray-50 to-gray-100 flex items-center justify-center p-4">
        <div className="w-full max-w-sm text-center">
          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-8">
            <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
              <CheckCircle2 size={32} className="text-green-600" />
            </div>
            <h2 className="text-xl font-bold text-gray-900 mb-2">Conta criada!</h2>
            <p className="text-gray-500 text-sm mb-6">
              Enviamos um e-mail de confirmação para <strong>{form.email}</strong>.
              Clique em <strong>"Confirmar cadastro"</strong> no e-mail: você será
              trazido de volta ao Almeida Finance automaticamente para ativar a conta.
            </p>
            <Link to="/login" className="btn-primary block text-center">
              Ir para o login
            </Link>
          </div>
        </div>
      </div>
    )
  }

  // Força de senha
  const forca = calcularForcaSenha(form.senha)

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 to-gray-100 flex items-center justify-center p-4">
      <div className="w-full max-w-sm">
        {/* Logo (branco) sobre painel na cor da marca p/ contraste no claro */}
        <div className="flex justify-center mb-8">
          <LogoMarca imgClassName="w-[180px] h-auto" padding="px-7 py-5" />
        </div>

        {/* Card */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6">
          <h2 className="text-xl font-bold text-gray-900">Comece agora</h2>
          <p className="text-sm text-gray-500 mt-1 mb-5">Organize suas finanças e planeje seu futuro.</p>

          {erro && (
            <div className="flex items-start gap-2 bg-red-50 border border-red-100 text-red-700 text-sm rounded-xl p-3 mb-4">
              <AlertCircle size={16} className="flex-shrink-0 mt-0.5" />
              <span>{erro}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="af-cad-nome" className="label">Nome</label>
              <div className="relative">
                <User size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  id="af-cad-nome" name="nome"
                  value={form.nome}
                  onChange={handleChange}
                  placeholder="Seu nome"
                  className="input pl-9"
                  required
                  autoComplete="name"
                />
              </div>
            </div>

            <div>
              <label htmlFor="af-cad-email" className="label">E-mail</label>
              <div className="relative">
                <Mail size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="email"
                  id="af-cad-email" name="email"
                  value={form.email}
                  onChange={handleChange}
                  placeholder="seu@email.com"
                  className="input pl-9"
                  required
                  autoComplete="email"
                  inputMode="email"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                />
              </div>
            </div>

            <div>
              <label htmlFor="af-cad-senha" className="label">Senha</label>
              <div className="relative">
                <Lock size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type={mostrarSenha ? 'text' : 'password'}
                  id="af-cad-senha" name="senha"
                  value={form.senha}
                  onChange={handleChange}
                  placeholder="Mínimo 6 caracteres"
                  className="input pl-9 pr-10"
                  required
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  onClick={() => setMostrarSenha(v => !v)}
                  aria-label={mostrarSenha ? 'Ocultar senha' : 'Mostrar senha'}
                  aria-pressed={mostrarSenha}
                  className="absolute right-0 top-1/2 -translate-y-1/2 w-11 h-11 flex items-center justify-center rounded-lg text-gray-400 hover:text-gray-600"
                >
                  {mostrarSenha ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              {/* Indicador de força da senha */}
              {form.senha.length > 0 && (
                <div className="mt-2">
                  <div className="flex gap-1">
                    {[1, 2, 3, 4].map(i => (
                      <div
                        key={i}
                        className={`h-1 flex-1 rounded-full transition-colors ${
                          i <= forca.nivel
                            ? forca.cor
                            : 'bg-gray-100'
                        }`}
                      />
                    ))}
                  </div>
                  <p className={`text-xs mt-1 ${forca.textoCor}`}>{forca.label}</p>
                </div>
              )}
            </div>

            <div>
              <label htmlFor="af-cad-confirmar" className="label">Confirmar senha</label>
              <div className="relative">
                <Lock size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type={mostrarSenha ? 'text' : 'password'}
                  id="af-cad-confirmar" name="confirmarSenha"
                  value={form.confirmarSenha}
                  onChange={handleChange}
                  placeholder="Repita a senha"
                  className="input pl-9"
                  required
                  autoComplete="new-password"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={carregando}
              className="btn-primary w-full py-2.5 flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {carregando ? (
                <>
                  <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                  Criando conta...
                </>
              ) : 'Criar minha conta'}
            </button>
          </form>
        </div>

        {/* Card discreto de privacidade e segurança. Apenas afirmações
            verificáveis sobre o comportamento do app — sem promessas de
            "100% seguro", certificações ou criptografia específica. */}
        <div className="bg-white/70 border border-gray-100 rounded-2xl p-4 mt-4">
          <div className="flex items-center gap-2">
            <ShieldCheck size={16} className="text-marca flex-shrink-0" />
            <h3 className="text-sm font-semibold text-gray-900">Sua privacidade importa</h3>
          </div>
          <p className="text-xs text-gray-500 mt-1">
            Seus dados financeiros são pessoais e merecem proteção.
          </p>
          <ul className="mt-3 space-y-1.5">
            <li className="flex items-start gap-2 text-xs text-gray-600">
              <Lock size={13} className="text-gray-400 flex-shrink-0 mt-0.5" />
              Seus dados não aparecem publicamente.
            </li>
            <li className="flex items-start gap-2 text-xs text-gray-600">
              <ShieldCheck size={13} className="text-gray-400 flex-shrink-0 mt-0.5" />
              Utilizamos controles de acesso para proteger suas informações.
            </li>
            <li className="flex items-start gap-2 text-xs text-gray-600">
              <EyeOff size={13} className="text-gray-400 flex-shrink-0 mt-0.5" />
              Você pode ocultar valores financeiros dentro do aplicativo.
            </li>
          </ul>
        </div>

        <p className="text-center text-sm text-gray-600 mt-4">
          Já tem uma conta?{' '}
          <Link to="/login" className="text-marca font-medium hover:underline">
            Entrar
          </Link>
        </p>
      </div>
    </div>
  )
}

function calcularForcaSenha(senha) {
  if (!senha) return { nivel: 0, label: '', cor: '', textoCor: '' }
  let score = 0
  if (senha.length >= 6) score++
  if (senha.length >= 10) score++
  if (/[A-Z]/.test(senha) && /[0-9]/.test(senha)) score++
  if (/[^A-Za-z0-9]/.test(senha)) score++

  const configs = [
    { nivel: 1, label: 'Fraca', cor: 'bg-red-400', textoCor: 'text-red-500' },
    { nivel: 2, label: 'Razoável', cor: 'bg-orange-400', textoCor: 'text-orange-500' },
    { nivel: 3, label: 'Boa', cor: 'bg-yellow-400', textoCor: 'text-yellow-600' },
    { nivel: 4, label: 'Forte', cor: 'bg-green-500', textoCor: 'text-green-600' },
  ]
  return configs[Math.max(0, score - 1)] ?? configs[0]
}

function traduzirErro(msg) {
  if (!msg) return 'Erro desconhecido. Tente novamente.'
  const m = msg.toLowerCase()
  if (m.includes('failed to fetch') || m.includes('network'))
    return 'Sem conexão com a internet. Verifique e tente novamente.'
  if (m.includes('user already registered') || m.includes('already been registered'))
    return 'Este e-mail já está cadastrado. Tente fazer login.'
  if (m.includes('password should be at least'))
    return 'A senha deve ter pelo menos 6 caracteres.'
  if (m.includes('unable to validate email'))
    return 'E-mail inválido. Verifique e tente novamente.'
  if (m.includes('too many requests') || m.includes('rate limit'))
    return 'Muitas tentativas. Aguarde alguns minutos.'
  if (m.includes('sending confirmation email') || m.includes('confirmation email'))
    return 'Não conseguimos enviar o e-mail de confirmação agora. Tente de novo em alguns minutos.'
  return 'Erro ao criar conta. Tente novamente.'
}
