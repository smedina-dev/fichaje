import { NextRequest, NextResponse } from 'next/server';
import { crearClienteSupabaseServidor } from '@/lib/supabase/server';
import { crearClienteSupabaseServicio } from '@/lib/supabase/service';

const uuidV4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!uuidV4.test(id)) {
    return NextResponse.json({ error: 'Identificador de punto inválido.' }, { status: 400 });
  }

  const supabase = await crearClienteSupabaseServidor();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError) {
    console.error('No se pudo validar la sesión para desvincular el kiosco:', authError.message);
    return NextResponse.json({ error: 'No se pudo validar la sesión.' }, { status: 401 });
  }
  if (!user) {
    return NextResponse.json({ error: 'Debes iniciar sesión como administrador.' }, { status: 401 });
  }

  const { data: perfil, error: perfilError } = await supabase
    .from('profiles')
    .select('rol')
    .eq('id', user.id)
    .maybeSingle();
  if (perfilError) {
    console.error('No se pudo verificar el rol al desvincular el kiosco:', perfilError.message);
    return NextResponse.json({ error: 'No se pudo verificar el rol.' }, { status: 500 });
  }
  if (perfil?.rol !== 'ADMIN') {
    return NextResponse.json({ error: 'Se requiere rol administrador.' }, { status: 403 });
  }

  const serviceClient = crearClienteSupabaseServicio();
  if (!serviceClient) {
    return NextResponse.json(
      { error: 'El servidor no tiene configurado el acceso seguro a Supabase.' },
      { status: 503 },
    );
  }
  const { error: emisionesError } = await serviceClient
    .from('emisiones_punto')
    .update({ consumed_at: new Date().toISOString() })
    .eq('punto_id', id)
    .is('consumed_at', null);
  if (emisionesError) {
    console.error('No se pudieron invalidar los QR activos del punto:', emisionesError.message);
    return NextResponse.json({ error: 'No se pudieron invalidar los QR activos.' }, { status: 500 });
  }
  const { error: deleteError } = await serviceClient
    .from('kioscos_punto')
    .delete()
    .eq('punto_id', id);
  if (deleteError) {
    console.error('No se pudo desvincular el equipo del kiosco:', deleteError.message);
    return NextResponse.json({ error: 'No se pudo desvincular el equipo.' }, { status: 500 });
  }
  return NextResponse.json({ desvinculado: true });
}
