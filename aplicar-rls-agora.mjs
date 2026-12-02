import { readFileSync } from 'fs'

const sql = readFileSync('CORRIGIR_RLS_DEV.sql', 'utf-8')

console.log('⚠️  Este script requer acesso administrativo ao banco')
console.log('📋 Execute manualmente o SQL em:')
console.log('   https://supabase.com/dashboard/project/gxfcfpdwyjqcrfssxgbi/sql\n')
console.log('Conteúdo do arquivo CORRIGIR_RLS_DEV.sql:\n')
console.log('─'.repeat(60))
console.log(sql)
console.log('─'.repeat(60))
