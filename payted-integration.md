# Integração Payted — referência

Fonte oficial consultada: documentação Payted fornecida pelo utilizador.
Endpoint de débito directo documentado: `POST https://pay.ted.co.mz/api/debit`.

A documentação indica autenticação via `Authorization: Bearer <API_KEY>` e criação de débitos directos com `POST /api/debit`.

Payload usado pela aplicação:

```json
{
  "app_id": 1,
  "valor_total": 1000,
  "referencia_externa": "Myfood-...",
  "metodo": "mpesa",
  "numero_cliente": "840000000",
  "percentagem_app": 100,
  "percentagem_parceiro": 0,
  "metadata": { "nome": "Nome do cliente" }
}
```

Métodos locais suportados no material consultado: `mpesa` e `emola`. O débito directo envia um pedido USSD para o telemóvel do cliente, que confirma com o PIN. O pedido inclui `app_id`, `valor_total`, `referencia_externa`, `metodo` e `numero_cliente`; os dados de entrega seguem em `metadata`.

A aplicação usa `PAYTED_SECRET_KEY` apenas no servidor, usa `PAYTED_API_BASE_URL` para a URL base, envia `currency: MZN`, normaliza o número para o formato internacional `258...` e permite escolher M-Pesa/e-Mola no checkout. As chaves não são incluídas no bundle do navegador.

A documentação também indica prefixos `sk_test_...` e `sk_prod_...`; a aplicação aceita igualmente `sk_sandbox_...` para a credencial fornecida. A chave pública `pk_...` deve ser configurada separadamente, se o dashboard a exigir, mas não substitui `PAYTED_API_BASE_URL` nem a chave secreta usada no header `Authorization`.

## Resultado da validação

Os endpoints anteriores `/api/v1/payments` e `/api/checkout` não correspondem ao tipo de checkout pretendido. A aplicação foi actualizada para `POST /api/debit`, com confirmação USSD e estados `pago`/`erro` convertidos para o polling interno.
