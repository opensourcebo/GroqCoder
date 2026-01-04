"use client";

import { useEffect, useRef, useState } from "react";
import { CodeFile } from "@/types";
import classNames from "classnames";
import { cn } from "@/lib/utils";
import { GridPattern } from "@/components/magic-ui/grid-pattern";

interface ReactPreviewProps {
  files: CodeFile[];
  isResizing: boolean;
  isAiWorking: boolean;
  ref: React.RefObject<HTMLDivElement | null>;
  device: "desktop" | "mobile";
  currentTab: string;
}

// Generate the HTML for React preview using ESM imports
const generateReactPreviewHtml = (files: CodeFile[]): string => {
  // Find the main App component
  const appFile = files.find(
    (f) => f.path === "src/App.jsx" || f.path === "src/App.tsx" || f.path === "app/page.tsx"
  );
  
  // Find the main CSS file
  const cssFile = files.find(
    (f) => f.path === "src/index.css" || f.path === "src/App.css" || f.path === "app/globals.css"
  );

  if (!appFile) {
    return `<!DOCTYPE html>
<html>
<head>
  <style>
    body { background: #0a0a0a; color: white; font-family: system-ui; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; }
    .message { text-align: center; padding: 2rem; }
    h1 { font-size: 1.5rem; margin-bottom: 0.5rem; }
    p { color: #888; }
  </style>
</head>
<body>
  <div class="message">
    <h1>No React App Found</h1>
    <p>Generate a React project to see the preview</p>
  </div>
</body>
</html>`;
  }

  // Extract CSS content
  const cssContent = cssFile?.content || "";
  const filesJson = JSON.stringify(files);
  
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>React Preview</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <script src="https://unpkg.com/@babel/standalone/babel.min.js"></script>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap" rel="stylesheet">
  <style>
    * { font-family: 'Inter', system-ui, sans-serif; }
    body { margin: 0; background: #000; color: white; }
    #root { width: 100%; height: 100vh; }
    ${cssContent}
  </style>
</head>
<body>
  <div id="root"></div>
  <div id="error-container" style="display:none; position:fixed; top:0; left:0; right:0; padding:20px; background:rgba(255,0,0,0.1); color:#ff6b6b; border-bottom:1px solid #ff0000; backdrop-filter:blur(4px); z-index: 9999;"></div>

  <script>
    // Console proxy
    const originalConsole = { ...console };
    ['log', 'error', 'warn', 'info'].forEach(method => {
      console[method] = (...args) => {
        // Send to parent
        try {
          window.parent.postMessage({
            type: 'console',
            level: method,
            args: args.map(a => String(a))
          }, '*');
        } catch (e) {
          // Ignore messaging errors
        }
        originalConsole[method](...args);
      };
    });

    // Error handler
    window.onerror = function(msg, url, line, col, error) {
      const errDiv = document.getElementById('error-container');
      errDiv.style.display = 'block';
      errDiv.innerHTML = '<strong>Runtime Error:</strong> ' + msg + '<br><small>' + (error?.stack || '') + '</small>';
      console.error(msg, error);
      return false;
    };

    window.addEventListener('unhandledrejection', function(event) {
      const errDiv = document.getElementById('error-container');
      errDiv.style.display = 'block';
      errDiv.innerHTML = '<strong>Unhandled Promise:</strong> ' + event.reason;
      console.error('Unhandled Promise:', event.reason);
    });

    // Files data
    const files = ${filesJson};
    
    async function init() {
      try {
        // 1. Setup Babel
        if (typeof Babel === 'undefined') {
          throw new Error("Babel not loaded. Check internet connection.");
        }

        Babel.registerPreset("react", {
          presets: [[Babel.availablePresets["react"]]]
        });

        // 2. Prepare files (Map paths to Blob URLs)
        const importMap = { imports: {} };

        // Add external dependencies to import map
        importMap.imports["react"] = "https://esm.sh/react@18";
        importMap.imports["react-dom/client"] = "https://esm.sh/react-dom@18/client";
        importMap.imports["lucide-react"] = "https://esm.sh/lucide-react@0.263.1";
        importMap.imports["framer-motion"] = "https://esm.sh/framer-motion@10.16.4";
        importMap.imports["clsx"] = "https://esm.sh/clsx";
        importMap.imports["tailwind-merge"] = "https://esm.sh/tailwind-merge";

        // Process files to Blobs
        for (const file of files) {
          if (file.path.endsWith('.css') || file.path.endsWith('.json')) continue;

          let code = file.content;

          const presets = ['react'];
          if (file.path.endsWith('.tsx') || file.path.endsWith('.ts')) {
            presets.push('typescript');
          }

          // Compile with Babel
          const result = Babel.transform(code, {
            presets: presets,
            filename: file.path,
            sourceType: 'module'
          });

          // Create Blob
          const blob = new Blob([result.code], { type: 'application/javascript' });
          const blobUrl = URL.createObjectURL(blob);

          // Register in import map (both exact path and relative-like)
          importMap.imports[file.path] = blobUrl;

          // Heuristic: map "./filename" (without ext) to this blob
          const relativePath = './' + file.path.replace(/^src\\//, '').replace(/\\.[^/.]+$/, "");
          importMap.imports[relativePath] = blobUrl;

          // Also map "./components/Button.jsx"
          const relativePathWithExt = './' + file.path.replace(/^src\\//, '');
          importMap.imports[relativePathWithExt] = blobUrl;
        }

        // Inject Import Map
        const mapScript = document.createElement('script');
        mapScript.type = 'importmap';
        mapScript.textContent = JSON.stringify(importMap);
        document.head.appendChild(mapScript);

        // 3. Load Main Entry Point
        const mainFile = files.find(f => f.path === 'src/main.jsx' || f.path === 'src/main.tsx') ||
                         files.find(f => f.path === 'src/App.jsx' || f.path === 'src/App.tsx') ||
                         files.find(f => f.path === 'app/page.tsx');

        if (!mainFile) throw new Error("No main entry file found (src/App.jsx or src/main.jsx)");

        // We import the main file via the map (using its full path key)
        const entryModule = mainFile.path;

        // Create starter script
        const script = document.createElement('script');
        script.type = 'module';
        script.textContent = \`
          import '\${entryModule}';
        \`;
        document.body.appendChild(script);

      } catch (err) {
        console.error("Init error:", err);
        const errDiv = document.getElementById('error-container');
        errDiv.innerHTML = '<strong>Setup Error:</strong> ' + err.message;
        errDiv.style.display = 'block';
      }
    }
    
    // Wait for Babel to load if needed
    if (document.readyState === 'complete') {
      init();
    } else {
      window.addEventListener('load', init);
    }
  </script>
</body>
</html>`;
};

export const ReactPreview = ({
  files,
  isResizing,
  isAiWorking,
  ref,
  device,
  currentTab,
}: ReactPreviewProps) => {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [previewHtml, setPreviewHtml] = useState<string>("");

  useEffect(() => {
    if (files && files.length > 0) {
      const html = generateReactPreviewHtml(files);
      setPreviewHtml(html);
    }
  }, [files]);

  return (
    <div
      ref={ref}
      className={classNames(
        "w-full border-l border-gray-900 h-full relative z-0 flex items-center justify-center",
        {
          "lg:p-4": currentTab !== "preview",
          "max-lg:h-0": currentTab === "chat",
          "max-lg:h-full": currentTab === "preview",
        }
      )}
    >
      <GridPattern
        x={-1}
        y={-1}
        strokeDasharray={"4 2"}
        className={cn(
          "[mask-image:radial-gradient(900px_circle_at_center,white,transparent)]"
        )}
      />
      <iframe
        id="react-preview-iframe"
        ref={iframeRef}
        title="React Preview"
        className={classNames(
          "w-full select-none transition-all duration-200 bg-black h-full",
          {
            "pointer-events-none": isResizing || isAiWorking,
            "lg:max-w-md lg:mx-auto lg:!rounded-[42px] lg:border-[8px] lg:border-neutral-700 lg:shadow-2xl lg:h-[80dvh] lg:max-h-[996px]":
              device === "mobile",
            "lg:border-[8px] lg:border-neutral-700 lg:shadow-2xl lg:rounded-[24px]":
              currentTab !== "preview" && device === "desktop",
          }
        )}
        srcDoc={previewHtml}
        sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-modals"
      />
    </div>
  );
};
