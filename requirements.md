# Requisitos — Vendora Beauty Moçambique

## Objectivo
Criar uma marca de comércio electrónico premium para cosméticos, skincare, haircare, barba e cuidados dos lábios, dedicada a clientes em Moçambique.

## Experiência pública
A homepage apresenta campanha visual, categorias de beleza, produtos em destaque, preços, promoções, prova social e chamadas à acção. O cliente pode adicionar ao carrinho ou clicar em **Comprar agora** para iniciar directamente o checkout.

## Checkout moçambicano
Antes do pagamento, o cliente preenche nome completo, número de telefone, WhatsApp, email opcional, província, cidade e bairro. O código postal é preenchido automaticamente a partir da província e cidade seleccionadas. O pagamento é iniciado através de débito directo Payted em ambiente sandbox, com moeda MZN, sem recolher dados de cartão no site.

## Painel de administração
A rota `/admin` funciona como back office interactivo para gerir produtos, estado publicado/rascunho, destaque da homepage, encomendas, clientes, definições, conteúdos de campanha, imagens e vídeos. Upload de media e pré-visualização ficam exclusivamente no painel admin; a homepage não exibe controlos de upload. Nesta fase, os dados operacionais do painel persistem no navegador; a fase de produção deve ligar a base de dados e autenticação.

## Automação e produção
As chaves Payted sandbox são guardadas no cofre seguro do projecto e nunca são enviadas para o navegador. O endpoint server-side usa `PAYTECH_SECRET_KEY` e pode mudar para credenciais de produção quando o dashboard Payted fornecer as chaves live.

## Próximas ligações de produção
Persistência real de encomendas, stock, media storage, autenticação/roles de administrador, validação final de códigos postais, associação do webhook Payted a estados persistidos, logística/entrega e configuração das credenciais live.
