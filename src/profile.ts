// Everything specific to Alisson's profile, in one place.
export const LOGIN = 'alissonbovenzo';
export const NAME = 'ALISSON DESANDRO BOVENZO';
export const DISPLAY_NAME = 'Alisson Desandro Bovenzo';
export const COMPANY = 'Astrahus';
export const COMPANY_URL = 'https://astrahus.com.br';
export const BLOG_URL = 'https://alissonbovenzo.github.io/';
export const X_HANDLE = 'alissonbovenzo';
export const LOCATION = 'São Paulo, São Paulo - Brasil';
export const PROFILE_REPO = 'alissonbovenzo/alissonbovenzo';

// Featured projects: his own public repositories (no forks), most recent first.
// Descriptions are written from each repository's own README or source.
export const FEATURED: {repo: string; kind: string; description: string; tagline: string; icon: string}[] = [
	{repo: 'nfc-writer', kind: 'Python CLI', icon: 'siPython', tagline: 'leitura e gravação NFC',
		description: 'Lê e grava números em cartões RFID 13.56 MHz com o leitor ACR122U (MIFARE Classic e NTAG21x).'},
	{repo: 'albion', kind: 'Discord bot', icon: 'siDiscord', tagline: 'bot de Discord',
		description: 'Bot de Discord feito com discord.js.'},
	{repo: 'bovenzo-cli', kind: 'Python CLI', icon: 'siPython', tagline: 'automação de tarefas',
		description: 'CLI em Python para automatizar tarefas repetitivas, como subir um servidor HTTP na pasta atual.'},
	{repo: 'chat-consumidor', kind: 'React app', icon: 'siReact', tagline: 'app React',
		description: 'Aplicação web em React (Create React App) com rotas e JWT.'},
	{repo: 'bot-teams-notify-pullrequest', kind: 'Python bot', icon: 'siPython', tagline: 'bot do Teams',
		description: 'Bot que recebe webhooks de um repositório e avisa no Microsoft Teams quando a ação acontece.'},
	{repo: 'astrahus', kind: 'Python web', icon: 'siPython', tagline: 'app web em Python',
		description: 'Aplicação web em Python com templates, usuários e banco de dados.'},
	{repo: 'alissonbovenzo.github.io', kind: 'Blog · Hexo', icon: 'siHexo', tagline: 'blog pessoal',
		description: 'Blog pessoal: tecnologia, startups e MVPs.'},
	{repo: 'test-ypse', kind: 'Web app', icon: 'siJavascript', tagline: 'teste para a Ypse',
		description: 'Aplicação de teste para a empresa Ypse.'},
	{repo: 'science-machine', kind: 'JavaScript', icon: 'siJavascript', tagline: 'algoritmos',
		description: 'A beautiful science machine for dummies and experts!'},
];
