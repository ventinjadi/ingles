# Inglês em Aquarela

Aplicativo web instalável de estudo pessoal do ecossistema Cultivo.

## Publicação
A página estática (GitHub Pages) contém somente a interface pública, login, lógica de autenticação e ícones. O conteúdo privado do curso, ilustrações e links de arquivos do Drive são carregados do Supabase após autenticação. O progresso permanece separado por usuário e lição, com políticas de acesso por usuário.
A chave publishable presente em cloud-config.js é uma chave pública destinada ao navegador, não uma credencial privilegiada.

## Desenvolvimento
- `index.html`: tela de entrada e estrutura do curso.
- `cloud.js`: autenticação, carregamento autorizado de recursos e sincronização de progresso.
- `styles.css`: identidade visual compartilhada.
- `manifest.webmanifest`, `sw.js`, `assets/`: instalação PWA.
- Conteúdo privado: tabelas `ingles_aquarela_resources` e `ingles_aquarela_progress`; somente contas autorizadas em `cultivo_allowed_users`.
- Os originais do material estão organizados no Google Drive da proprietária.
