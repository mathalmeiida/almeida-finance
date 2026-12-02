# Ajuste pendente — encerramento de conta

Em `src/contexts/AuthContext.jsx`, substituir apenas a função `encerrarMinhaConta()` pela integração abaixo. A RPC já existe no DEV. Não publicar o frontend antes de a RPC compatível existir no ambiente de destino.

```js
async function encerrarMinhaConta() {
  if (!usuario) throw new Error('Usuário não autenticado.')
  const { data, error } = await supabase.rpc('af_encerrar_minha_conta')
  if (error) throw error
  if (data !== true) throw new Error('Não foi possível encerrar a conta.')
  limparTudo()
  await sair()
}
```

Esta é uma proposta de integração, não um patch aplicado. Validar limpeza local mesmo se logout falhar e eventual desativação de notificações: `sair()` tenta atualizar push_subscriptions após a conta já ter sido desativada; futuras regras de conta ativa podem bloquear essa atualização. Não remover proteções para contornar esse problema. Testar com uma conta descartável DEV. A operação é desativação lógica, não exclusão dos dados pessoais.
