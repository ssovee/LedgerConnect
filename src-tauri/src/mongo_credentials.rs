pub fn load_uri() -> Result<Option<String>, String> {
    let mut search_dirs = Vec::new();
    if let Ok(executable) = std::env::current_exe() {
        search_dirs.extend(executable.ancestors().map(std::path::Path::to_path_buf));
    }
    if let Ok(current_dir) = std::env::current_dir() {
        search_dirs.extend(current_dir.ancestors().map(std::path::Path::to_path_buf));
    }

    for directory in search_dirs {
        let path = directory.join(".env");
        if path.is_file() {
            dotenvy::from_path(&path).map_err(|_| "Could not load the local MongoDB environment file.".to_string())?;
            break;
        }
    }

    match std::env::var("MONGODB_URI") {
        Ok(uri) if !uri.trim().is_empty() => Ok(Some(uri.trim().to_owned())),
        Ok(_) | Err(std::env::VarError::NotPresent) => Ok(None),
        Err(std::env::VarError::NotUnicode(_)) => Err("The MongoDB environment value is not valid text.".into()),
    }
}

