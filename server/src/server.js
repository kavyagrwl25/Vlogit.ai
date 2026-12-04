import 'dotenv/config'
import app from './app.js'

// dotenv runs before app.js reads CLIENT_URL during its initialization.
const port = process.env.PORT || 5000

app.listen(port, () => {
  console.log(`Vlogit.AI server is running at http://localhost:${port}`)
})
