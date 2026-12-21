package com.rayandiniz.leitorpdf;

import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.provider.OpenableColumns;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;

/**
 * Recebe o PDF que outro app mandou abrir (ACTION_VIEW, "Abrir com") ou compartilhar (ACTION_SEND).
 * Copia o arquivo para a pasta de cache do app e diz à página onde ele ficou; a página lê e apaga a cópia.
 * Não pede permissão de armazenamento: o outro app empresta o acesso só a esse arquivo.
 */
@CapacitorPlugin(name = "ArquivoAberto")
public class ArquivoAbertoPlugin extends Plugin {

    private static final long MAX_BYTES = 512L * 1024 * 1024;
    private static final String PASTA = "abertos";
    private JSObject pendente = null;

    @Override
    public void load() {
        limparPasta();
        Intent intent = getActivity().getIntent();
        if (intent != null) receber(intent);
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        receber(intent);
    }

    /** A página pergunta, ao abrir, se o app foi aberto com um PDF. */
    @PluginMethod
    public void pendente(PluginCall call) {
        JSObject r = pendente != null ? pendente : new JSObject();
        pendente = null;
        call.resolve(r);
    }

    /** A página já leu a cópia: apaga do cache. */
    @PluginMethod
    public void descartar(PluginCall call) {
        String caminho = call.getString("caminho", "");
        File pasta = new File(getContext().getCacheDir(), PASTA);
        File arquivo = new File(caminho);
        try {
            if (arquivo.getCanonicalPath().startsWith(pasta.getCanonicalPath() + File.separator)) arquivo.delete();
        } catch (Exception e) {
            // nada a apagar
        }
        call.resolve();
    }

    private void receber(Intent intent) {
        Uri uri = null;
        String acao = intent.getAction();
        if (Intent.ACTION_VIEW.equals(acao)) {
            uri = intent.getData();
        } else if (Intent.ACTION_SEND.equals(acao)) {
            if (Build.VERSION.SDK_INT >= 33) {
                uri = intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri.class);
            } else {
                uri = (Uri) intent.getParcelableExtra(Intent.EXTRA_STREAM);
            }
        }
        if (uri == null) return;
        String esquema = uri.getScheme();
        // Só content:// (o jeito certo de um app emprestar um arquivo a outro). file:// de outro app é recusado.
        if (!ContentResolver.SCHEME_CONTENT.equals(esquema)) return;
        // Não deixa a mesma intent abrir o arquivo de novo quando a tela for recriada.
        intent.setAction(Intent.ACTION_MAIN);
        final Uri origem = uri;
        new Thread(() -> {
            JSObject dados = copiar(origem);
            if (dados == null) return;
            // Se a página já está ouvindo, entrega na hora; senão, guarda até ela perguntar.
            if (hasListeners("arquivo")) notifyListeners("arquivo", dados);
            else pendente = dados;
        }).start();
    }

    private JSObject copiar(Uri uri) {
        ContentResolver resolver = getContext().getContentResolver();
        String nome = "documento.pdf";
        try (Cursor c = resolver.query(uri, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (c != null && c.moveToFirst() && !c.isNull(0)) nome = c.getString(0);
        } catch (Exception e) {
            // fica com o nome padrão
        }
        nome = nome.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_");
        if (nome.length() > 120) nome = nome.substring(0, 120);
        File pasta = new File(getContext().getCacheDir(), PASTA);
        if (!pasta.exists() && !pasta.mkdirs()) return null;
        File destino = new File(pasta, System.currentTimeMillis() + ".pdf");
        long total = 0;
        try (InputStream entrada = resolver.openInputStream(uri); OutputStream saida = new FileOutputStream(destino)) {
            if (entrada == null) return null;
            byte[] buffer = new byte[64 * 1024];
            int lidos;
            while ((lidos = entrada.read(buffer)) != -1) {
                total += lidos;
                if (total > MAX_BYTES) throw new IllegalStateException("grande demais");
                saida.write(buffer, 0, lidos);
            }
        } catch (Exception e) {
            destino.delete();
            return null;
        }
        JSObject r = new JSObject();
        r.put("caminho", destino.getAbsolutePath());
        r.put("nome", nome);
        r.put("tamanho", total);
        return r;
    }

    private void limparPasta() {
        File pasta = new File(getContext().getCacheDir(), PASTA);
        File[] arquivos = pasta.listFiles();
        if (arquivos == null) return;
        for (File f : arquivos) f.delete();
    }
}
