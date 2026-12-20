import { Separator } from 'radix-ui';

function App() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-neutral-50 px-6 text-neutral-900">
      <div className="w-full max-w-md text-center">
        <h1 className="text-4xl font-semibold tracking-tight">Dihedral</h1>
        <Separator.Root className="mx-auto my-4 h-px w-24 bg-neutral-300" decorative />
        <p className="text-base text-neutral-600">
          Editor de dibujo diédrico para web y escritorio.
        </p>
      </div>
    </main>
  );
}

export default App;
