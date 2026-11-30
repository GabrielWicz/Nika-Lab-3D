import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import { browserSessionPersistence, initializeAuth, signInWithEmailAndPassword, signOut } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { collection, doc, getDocFromServer, getDocsFromServer, getFirestore, runTransaction } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import { alteracoes, conflito, grupos } from './dados.mjs';

export async function conectar() {
  const config = await fetch('/__/firebase/init.json', { cache: 'no-store' });
  if (!config.ok) throw new Error('Configure o projeto no Firebase Hosting para conectar o sistema.');
  const app = initializeApp(await config.json());
  const auth = initializeAuth(app, { persistence: browserSessionPersistence });
  const db = getFirestore(app);
  const controle = doc(db, 'gestao', 'nika');
  await auth.authStateReady();

  async function carregar() {
    if (!auth.currentUser) throw Object.assign(new Error('Entre para acessar o sistema.'), { status: 401 });
    for (let tentativa = 0; tentativa < 3; tentativa++) {
      const version = (await getDocFromServer(controle)).data()?.version ?? 0;
      const entries = await Promise.all(grupos.map(async grupo => {
        const query = await getDocsFromServer(collection(controle, grupo));
        const registros = query.docs.sort((a, b) => a.id.localeCompare(b.id))
          .map(item => ({ ...item.data(), _doc: item.id }));
        return [grupo, registros];
      }));
      if (((await getDocFromServer(controle)).data()?.version ?? 0) === version) {
        return { version, data: Object.fromEntries(entries) };
      }
    }
    throw conflito();
  }

  return {
    carregar,
    async entrar(email, senha) {
      try {
        await signInWithEmailAndPassword(auth, email, senha);
      } catch (error) {
        if (error.code === 'auth/network-request-failed') throw new Error('Verifique sua conexão e tente novamente.');
        throw new Error('Não foi possível entrar. Confira o e-mail e a senha.');
      }
      try {
        return await carregar();
      } catch (error) {
        await signOut(auth);
        throw error;
      }
    },
    sair: () => signOut(auth),
    async salvar(anterior, data) {
      const writes = alteracoes(anterior.data, data, anterior.version + 1);
      if (writes.length > 450) throw new Error('O importador aceita até 450 registros em uma única operação.');
      return runTransaction(db, async transaction => {
        const version = (await transaction.get(controle)).data()?.version ?? 0;
        if (version !== anterior.version) throw conflito();
        if (!writes.length) return { version };
        transaction.set(controle, { version: version + 1, modelo: 2 });
        for (const { grupo, id, registro } of writes) {
          const ref = doc(controle, grupo, id);
          if (registro) transaction.set(ref, registro);
          else transaction.delete(ref);
        }
        return { version: version + 1 };
      });
    }
  };
}
